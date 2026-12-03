//! yt-dlp integration for YouTube and X video metadata preview and download into Vimpo Library.

#[cfg(not(target_arch = "wasm32"))]
use std::fs;
#[cfg(not(target_arch = "wasm32"))]
use std::io::{BufRead, BufReader};
#[cfg(not(target_arch = "wasm32"))]
use std::path::{Path, PathBuf};
#[cfg(not(target_arch = "wasm32"))]
use std::process::Stdio;
use std::sync::{Mutex, OnceLock};
#[cfg(not(target_arch = "wasm32"))]
use crate::process::background_command;

use nsh_core::prelude::*;
use serde::Serialize;

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
struct DownloadProgress {
    active: bool,
    url: String,
    stage: String,
    percent: f32,
    speed: String,
    eta: String,
}

fn dl_progress_state() -> &'static Mutex<DownloadProgress> {
    static STATE: OnceLock<Mutex<DownloadProgress>> = OnceLock::new();
    STATE.get_or_init(|| Mutex::new(DownloadProgress::default()))
}

fn set_dl_progress(f: impl FnOnce(&mut DownloadProgress)) {
    if let Ok(mut guard) = dl_progress_state().lock() {
        f(&mut guard);
    }
}

#[cfg(not(target_arch = "wasm32"))]
pub(crate) fn parse_ytdlp_progress_line(line: &str) -> Option<(f32, String, String)> {
    let trimmed = line.trim();
    if !trimmed.starts_with("[download]") {
        return None;
    }
    let rest = trimmed.strip_prefix("[download]")?.trim();
    let pct_pos = rest.find('%')?;
    let pct_str = rest[..pct_pos].trim().split_whitespace().last()?;
    let pct = pct_str.parse::<f32>().ok()?.clamp(0.0, 100.0);

    let speed = rest
        .split(" at ")
        .nth(1)
        .and_then(|s| s.split_whitespace().next())
        .unwrap_or("")
        .to_owned();
    let eta = rest
        .split(" ETA ")
        .nth(1)
        .and_then(|s| s.split_whitespace().next())
        .unwrap_or("")
        .to_owned();
    Some((pct, speed, eta))
}

#[cfg(not(target_arch = "wasm32"))]
use crate::expand_tilde;
#[cfg(not(target_arch = "wasm32"))]
use crate::library::{VideoItem, hydrate_urls, now_ms, probe_media, sanitize_slug};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct VideoPreviewResult {
    ok: bool,
    error: String,
    id: String,
    title: String,
    uploader: String,
    duration_secs: f64,
    thumbnail_url: String,
    webpage_url: String,
    source: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct DownloadResult {
    ok: bool,
    error: String,
    #[cfg(not(target_arch = "wasm32"))]
    item: Option<VideoItem>,
    #[cfg(target_arch = "wasm32")]
    item: Option<serde_json::Value>,
}

#[cfg(not(target_arch = "wasm32"))]
fn find_yt_dlp() -> PathBuf {
    crate::resolve_binary_with_source("yt-dlp")
        .map(|(p, _)| p)
        .unwrap_or_else(|| PathBuf::from(crate::bin_name("yt-dlp")))
}

#[cfg(not(target_arch = "wasm32"))]
fn detect_source_from_url(url: &str) -> &'static str {
    let lower = url.to_ascii_lowercase();
    if lower.contains("x.com/") || lower.contains("twitter.com/") {
        "x"
    } else if lower.contains("youtube.com/") || lower.contains("youtu.be/") {
        "youtube"
    } else {
        "youtube"
    }
}

#[cfg(not(target_arch = "wasm32"))]
fn format_selector(quality: &str) -> &'static str {
    // Prefer H.264 (avc1) + AAC (mp4a) in MP4 so videos play natively in Windows Media Foundation
    // and macOS AVFoundation without requiring third-party AV1/VP9 codec extensions.
    match quality {
        "1080p" => "bv*[height<=1080][vcodec^=avc1][ext=mp4]+ba[acodec^=mp4a][ext=m4a]/bv*[height<=1080][vcodec^=avc1]+ba[acodec^=mp4a]/b[height<=1080][vcodec^=avc1][ext=mp4]/bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/bv*[height<=1080]+ba/b",
        "720p" => "bv*[height<=720][vcodec^=avc1][ext=mp4]+ba[acodec^=mp4a][ext=m4a]/bv*[height<=720][vcodec^=avc1]+ba[acodec^=mp4a]/b[height<=720][vcodec^=avc1][ext=mp4]/bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/bv*[height<=720]+ba/b",
        "audio" => "ba[acodec^=mp4a][ext=m4a]/ba[ext=m4a]/ba",
        _ => "bv*[vcodec^=avc1][ext=mp4]+ba[acodec^=mp4a][ext=m4a]/bv*[vcodec^=avc1]+ba[acodec^=mp4a]/b[vcodec^=avc1][ext=mp4]/bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b",
    }
}

#[cfg(not(target_arch = "wasm32"))]
fn probe_codecs(video_path: &Path) -> (String, String) {
    let ffprobe_bin = crate::resolve_binary_with_source("ffprobe")
        .map(|(p, _)| p)
        .unwrap_or_else(|| PathBuf::from(crate::bin_name("ffprobe")));
    let Ok(out) = background_command(&ffprobe_bin)
        .args([
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_streams",
        ])
        .arg(video_path)
        .output()
    else {
        return (String::new(), String::new());
    };
    if !out.status.success() {
        return (String::new(), String::new());
    }
    let Ok(val) = serde_json::from_slice::<serde_json::Value>(&out.stdout) else {
        return (String::new(), String::new());
    };
    let mut vcodec = String::new();
    let mut acodec = String::new();
    if let Some(streams) = val.get("streams").and_then(|s| s.as_array()) {
        for stream in streams {
            let kind = stream.get("codec_type").and_then(|t| t.as_str()).unwrap_or("");
            let codec = stream
                .get("codec_name")
                .and_then(|c| c.as_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            if kind == "video" && vcodec.is_empty() {
                vcodec = codec;
            } else if kind == "audio" && acodec.is_empty() {
                acodec = codec;
            }
        }
    }
    (vcodec, acodec)
}

#[cfg(not(target_arch = "wasm32"))]
fn ensure_compatible_mp4(item_dir: &Path, video_file: &str) -> String {
    let src_path = item_dir.join(video_file);
    let ext = src_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    if ext == "m4a" {
        return video_file.to_owned();
    }

    let (vcodec, acodec) = probe_codecs(&src_path);
    let video_ok = vcodec.is_empty() || vcodec == "h264";
    let audio_ok = acodec.is_empty() || acodec == "aac" || acodec == "mp3";
    if video_ok && audio_ok && ext == "mp4" {
        return video_file.to_owned();
    }

    set_dl_progress(|p| {
        p.stage = "Converting to compatible MP4...".to_owned();
        p.percent = 99.0;
        p.speed.clear();
        p.eta.clear();
    });

    let ffmpeg_bin = crate::resolve_binary_with_source("ffmpeg")
        .map(|(p, _)| p)
        .unwrap_or_else(|| PathBuf::from(crate::bin_name("ffmpeg")));
    let tmp_out = item_dir.join("video.compat.mp4");
    let mut cmd = background_command(&ffmpeg_bin);
    cmd.args(["-y", "-i"]).arg(&src_path);
    if video_ok {
        cmd.args(["-c:v", "copy"]);
    } else {
        cmd.args(["-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p"]);
    }
    if audio_ok {
        cmd.args(["-c:a", "copy"]);
    } else {
        cmd.args(["-c:a", "aac", "-b:a", "192k"]);
    }
    cmd.args(["-movflags", "+faststart"]).arg(&tmp_out);

    let ok = cmd
        .output()
        .map(|o| o.status.success() && tmp_out.exists())
        .unwrap_or(false);
    if !ok {
        let _ = fs::remove_file(&tmp_out);
        return video_file.to_owned();
    }

    let final_path = item_dir.join("video.mp4");
    if src_path != final_path {
        let _ = fs::remove_file(&src_path);
    }
    if fs::rename(&tmp_out, &final_path).is_ok() {
        "video.mp4".to_owned()
    } else {
        let _ = fs::remove_file(&tmp_out);
        video_file.to_owned()
    }
}

#[cfg(not(target_arch = "wasm32"))]
fn is_subtitle_download_error(stderr: &str) -> bool {
    let lower = stderr.to_ascii_lowercase();
    lower.contains("unable to download video subtitles")
        || (lower.contains("subtitle") && lower.contains("429"))
        || (lower.contains("subtitles") && lower.contains("http error"))
}

#[cfg(not(target_arch = "wasm32"))]
fn run_ytdlp_download(
    ytdlp: &Path,
    output_template: &Path,
    quality: &str,
    download_subs: bool,
    proxy: &str,
    url: &str,
) -> Result<(), String> {
    let mut dl_cmd = background_command(ytdlp);
    dl_cmd
        .args([
            "--no-playlist",
            "--no-warnings",
            "--newline",
            "--progress",
            "-f",
            format_selector(quality),
            "--merge-output-format",
            "mp4",
            "--write-thumbnail",
            "--convert-thumbnails",
            "jpg",
            "-o",
        ])
        .arg(output_template);

    if download_subs {
        dl_cmd.args([
            "--write-subs",
            "--write-auto-subs",
            "--sub-format",
            "vtt/srt/best",
            "--sub-langs",
            "en,zh-Hans",
            "--sleep-subtitles",
            "1",
        ]);
    }
    if !proxy.trim().is_empty() {
        dl_cmd.args(["--proxy", proxy.trim()]);
    }
    dl_cmd
        .arg(url)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = dl_cmd
        .spawn()
        .map_err(|e| format!("Failed to run yt-dlp: {e}"))?;

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    let stderr_handle = std::thread::spawn(move || {
        let mut last_err = String::new();
        if let Some(err_stream) = stderr {
            let reader = BufReader::new(err_stream);
            for line in reader.lines().map_while(Result::ok) {
                if !line.trim().is_empty() {
                    last_err = line;
                }
            }
        }
        last_err
    });

    if let Some(out_stream) = stdout {
        let reader = BufReader::new(out_stream);
        for line in reader.lines().map_while(Result::ok) {
            if let Some((pct, speed, eta)) = parse_ytdlp_progress_line(&line) {
                set_dl_progress(|p| {
                    p.stage = "Downloading media...".to_owned();
                    p.percent = pct;
                    p.speed = speed;
                    p.eta = eta;
                });
            } else if line.contains("[Merger]") || line.contains("[Fixup") {
                set_dl_progress(|p| {
                    p.stage = "Merging audio & video...".to_owned();
                    p.percent = 99.0;
                    p.speed.clear();
                    p.eta.clear();
                });
            }
        }
    }

    let status = child
        .wait()
        .map_err(|e| format!("Failed waiting for yt-dlp: {e}"))?;
    let last_stderr = stderr_handle.join().unwrap_or_default();

    if status.success() {
        Ok(())
    } else if last_stderr.trim().is_empty() {
        Err("yt-dlp download failed".to_owned())
    } else {
        Err(last_stderr)
    }
}

#[cfg(not(target_arch = "wasm32"))]
fn normalize_downloaded_assets(folder: &Path) -> (Option<String>, Option<String>, Option<String>) {
    let mut video_file = None;
    let mut cover_file = None;
    let mut subtitle_file = None;

    let Ok(entries) = fs::read_dir(folder) else {
        return (None, None, None);
    };

    let mut files: Vec<PathBuf> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_file())
        .collect();
    files.sort();

    for path in &files {
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .unwrap_or_default();
        let fname = path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default();

        if video_file.is_none()
            && matches!(ext.as_str(), "mp4" | "mkv" | "webm" | "mov" | "m4a")
        {
            video_file = Some(fname);
        } else if cover_file.is_none() && matches!(ext.as_str(), "jpg" | "jpeg" | "png" | "webp") {
            let target = folder.join("cover.jpg");
            if path != &target {
                let _ = fs::rename(path, &target);
            }
            cover_file = Some("cover.jpg".to_owned());
        } else if subtitle_file.is_none() && matches!(ext.as_str(), "srt" | "vtt") {
            let dest_name = format!("subtitles.{ext}");
            let target = folder.join(&dest_name);
            if path != &target {
                let _ = fs::rename(path, &target);
            }
            subtitle_file = Some(dest_name);
        }
    }

    (video_file, cover_file, subtitle_file)
}

/// Native yt-dlp video preview and download manager.
#[module]
pub struct SubraDownloader;

#[module]
impl SubraDownloader {
    /// Returns live yt-dlp download progress JSON (`{ active, url, stage, percent, speed, eta }`).
    pub fn get_download_progress() -> String {
        let snap = dl_progress_state()
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default();
        serde_json::to_string(&snap).unwrap_or_else(|_| "{}".to_owned())
    }

    /// Fetches metadata for a YouTube or X URL using `yt-dlp --dump-json`.
    pub async fn fetch_video_info(url: String, proxy: String) -> String {
        let trimmed = url.trim().to_owned();
        if trimmed.is_empty() {
            return serde_json::to_string(&VideoPreviewResult {
                ok: false,
                error: "Please paste a video URL first.".to_owned(),
                id: String::new(),
                title: String::new(),
                uploader: String::new(),
                duration_secs: 0.0,
                thumbnail_url: String::new(),
                webpage_url: String::new(),
                source: "youtube".to_owned(),
            })
            .unwrap_or_default();
        }

        #[cfg(not(target_arch = "wasm32"))]
        let result = blocking(move || -> VideoPreviewResult {
            let ytdlp = find_yt_dlp();
            let mut cmd = background_command(&ytdlp);
            cmd.args(["--dump-json", "--no-playlist", "--no-warnings"]);
            if !proxy.trim().is_empty() {
                cmd.args(["--proxy", proxy.trim()]);
            }
            cmd.arg(&trimmed);

            match cmd.output() {
                Ok(out) if out.status.success() => {
                    let Ok(val) = serde_json::from_slice::<serde_json::Value>(&out.stdout) else {
                        return VideoPreviewResult {
                            ok: false,
                            error: "Failed to parse yt-dlp metadata JSON.".to_owned(),
                            id: String::new(),
                            title: String::new(),
                            uploader: String::new(),
                            duration_secs: 0.0,
                            thumbnail_url: String::new(),
                            webpage_url: trimmed,
                            source: "youtube".to_owned(),
                        };
                    };
                    let id = val
                        .get("id")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_owned();
                    let title = val
                        .get("title")
                        .and_then(|v| v.as_str())
                        .unwrap_or("Untitled Video")
                        .to_owned();
                    let uploader = val
                        .get("uploader")
                        .or_else(|| val.get("channel"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_owned();
                    let duration_secs = val
                        .get("duration")
                        .and_then(|v| v.as_f64())
                        .unwrap_or(0.0);
                    let thumbnail_url = val
                        .get("thumbnail")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_owned();
                    let webpage_url = val
                        .get("webpage_url")
                        .and_then(|v| v.as_str())
                        .unwrap_or(&trimmed)
                        .to_owned();
                    let source = detect_source_from_url(&webpage_url).to_owned();

                    VideoPreviewResult {
                        ok: true,
                        error: String::new(),
                        id,
                        title,
                        uploader,
                        duration_secs,
                        thumbnail_url,
                        webpage_url,
                        source,
                    }
                }
                Ok(out) => {
                    let stderr = String::from_utf8_lossy(&out.stderr);
                    let msg = stderr
                        .lines()
                        .rfind(|l| !l.trim().is_empty())
                        .unwrap_or("yt-dlp failed to fetch video info")
                        .to_owned();
                    VideoPreviewResult {
                        ok: false,
                        error: msg,
                        id: String::new(),
                        title: String::new(),
                        uploader: String::new(),
                        duration_secs: 0.0,
                        thumbnail_url: String::new(),
                        webpage_url: trimmed,
                        source: "youtube".to_owned(),
                    }
                }
                Err(e) => VideoPreviewResult {
                    ok: false,
                    error: format!("Failed to run yt-dlp: {e}"),
                    id: String::new(),
                    title: String::new(),
                    uploader: String::new(),
                    duration_secs: 0.0,
                    thumbnail_url: String::new(),
                    webpage_url: trimmed,
                    source: "youtube".to_owned(),
                },
            }
        })
        .await
        .unwrap_or_else(|e| VideoPreviewResult {
            ok: false,
            error: format!("Metadata task failed: {e}"),
            id: String::new(),
            title: String::new(),
            uploader: String::new(),
            duration_secs: 0.0,
            thumbnail_url: String::new(),
            webpage_url: String::new(),
            source: "youtube".to_owned(),
        });

        #[cfg(target_arch = "wasm32")]
        let result = {
            let _ = proxy;
            VideoPreviewResult {
                ok: false,
                error: "yt-dlp video fetching is only available in the desktop app.".to_owned(),
                id: String::new(),
                title: String::new(),
                uploader: String::new(),
                duration_secs: 0.0,
                thumbnail_url: String::new(),
                webpage_url: trimmed,
                source: "youtube".to_owned(),
            }
        };

        serde_json::to_string(&result).unwrap_or_default()
    }

    /// Downloads a video from YouTube or X using `yt-dlp` directly into the Vimpo Library.
    pub async fn download_video(
        url: String,
        library_path: String,
        source: String,
        quality: String,
        download_subs: bool,
        proxy: String,
    ) -> String {
        let trimmed = url.trim().to_owned();
        if trimmed.is_empty() {
            return serde_json::to_string(&DownloadResult {
                ok: false,
                error: "Please enter a video URL.".to_owned(),
                item: None,
            })
            .unwrap_or_default();
        }

        #[cfg(not(target_arch = "wasm32"))]
        let result = blocking(move || -> DownloadResult {
            set_dl_progress(|p| {
                p.active = true;
                p.url = trimmed.clone();
                p.stage = "Fetching metadata...".to_owned();
                p.percent = 0.0;
                p.speed.clear();
                p.eta.clear();
            });
            let finish_dl = || {
                set_dl_progress(|p| {
                    p.active = false;
                });
            };

            let ytdlp = find_yt_dlp();
            let root = expand_tilde(&library_path);
            if let Err(e) = fs::create_dir_all(&root) {
                finish_dl();
                return DownloadResult {
                    ok: false,
                    error: format!("Failed to create library folder: {e}"),
                    item: None,
                };
            }

            // 1. Fetch basic metadata first for folder naming & title
            let mut meta_cmd = background_command(&ytdlp);
            meta_cmd.args(["--dump-json", "--no-playlist", "--no-warnings"]);
            if !proxy.trim().is_empty() {
                meta_cmd.args(["--proxy", proxy.trim()]);
            }
            meta_cmd.arg(&trimmed);

            let (title, remote_id, meta_duration) = match meta_cmd.output() {
                Ok(out) if out.status.success() => {
                    if let Ok(val) = serde_json::from_slice::<serde_json::Value>(&out.stdout) {
                        let t = val
                            .get("title")
                            .and_then(|v| v.as_str())
                            .unwrap_or("Downloaded Video")
                            .to_owned();
                        let rid = val
                            .get("id")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_owned();
                        let dur = val
                            .get("duration")
                            .and_then(|v| v.as_f64())
                            .unwrap_or(0.0);
                        (t, rid, dur)
                    } else {
                        ("Downloaded Video".to_owned(), String::new(), 0.0)
                    }
                }
                Ok(out) => {
                    finish_dl();
                    let stderr = String::from_utf8_lossy(&out.stderr);
                    let msg = stderr
                        .lines()
                        .rfind(|l| !l.trim().is_empty())
                        .unwrap_or("yt-dlp failed to inspect URL")
                        .to_owned();
                    return DownloadResult {
                        ok: false,
                        error: msg,
                        item: None,
                    };
                }
                Err(e) => {
                    finish_dl();
                    return DownloadResult {
                        ok: false,
                        error: format!("Failed to invoke yt-dlp: {e}"),
                        item: None,
                    };
                }
            };

            let ts = now_ms();
            let folder_id = if !remote_id.is_empty() {
                format!("{}-{}", sanitize_slug(&title), remote_id)
            } else {
                format!("{}-{ts}", sanitize_slug(&title))
            };
            let item_dir = root.join(&folder_id);
            if let Err(e) = fs::create_dir_all(&item_dir) {
                finish_dl();
                return DownloadResult {
                    ok: false,
                    error: format!("Failed to create video folder: {e}"),
                    item: None,
                };
            }

            // 2. Download video + thumbnail + optional subtitles with live progress
            set_dl_progress(|p| {
                p.stage = "Downloading media...".to_owned();
                p.percent = 2.0;
            });

            let output_template = item_dir.join("video.%(ext)s");
            let dl_result = match run_ytdlp_download(
                &ytdlp,
                &output_template,
                &quality,
                download_subs,
                &proxy,
                &trimmed,
            ) {
                Ok(()) => Ok(()),
                Err(err) if download_subs && is_subtitle_download_error(&err) => {
                    // YouTube frequently rate-limits timedtext/subtitle requests (HTTP 429).
                    // Retry without subtitles so the video still downloads cleanly; users can
                    // transcribe locally with Whisper afterwards.
                    set_dl_progress(|p| {
                        p.stage = "Subtitles rate-limited, downloading video...".to_owned();
                        p.percent = 5.0;
                        p.speed.clear();
                        p.eta.clear();
                    });
                    run_ytdlp_download(
                        &ytdlp,
                        &output_template,
                        &quality,
                        false,
                        &proxy,
                        &trimmed,
                    )
                }
                Err(err) => Err(err),
            };

            if let Err(msg) = dl_result {
                finish_dl();
                return DownloadResult {
                    ok: false,
                    error: msg,
                    item: None,
                };
            }

            let (video_file_opt, cover_file, subtitle_file) =
                normalize_downloaded_assets(&item_dir);
            let Some(raw_video_file) = video_file_opt else {
                finish_dl();
                return DownloadResult {
                    ok: false,
                    error: "Download finished but no video file was produced.".to_owned(),
                    item: None,
                };
            };

            let video_file = ensure_compatible_mp4(&item_dir, &raw_video_file);
            let video_path = item_dir.join(&video_file);
            let file_size_bytes = fs::metadata(&video_path).map(|m| m.len()).unwrap_or(0);
            let (probed_duration, width, height) = probe_media(&video_path);
            let duration_secs = if probed_duration > 0.0 {
                probed_duration
            } else {
                meta_duration
            };

            let normalized_source = if source.trim().is_empty() {
                detect_source_from_url(&trimmed).to_owned()
            } else {
                source
            };

            let mut item = VideoItem {
                id: folder_id,
                title,
                source: normalized_source,
                video_file,
                cover_file,
                subtitle_file,
                duration_secs,
                width,
                height,
                file_size_bytes,
                created_at_ms: ts,
                last_position_secs: 0.0,
                video_url: String::new(),
                cover_url: String::new(),
            };

            if let Ok(json) = serde_json::to_string_pretty(&item) {
                let _ = crate::atomic_write(&item_dir.join("item.json"), json.as_bytes());
            }
            hydrate_urls(&item_dir, &mut item);

            set_dl_progress(|p| {
                p.stage = "Done".to_owned();
                p.percent = 100.0;
                p.active = false;
            });

            DownloadResult {
                ok: true,
                error: String::new(),
                item: Some(item),
            }
        })
        .await
        .unwrap_or_else(|e| DownloadResult {
            ok: false,
            error: format!("Download task failed: {e}"),
            item: None,
        });

        #[cfg(target_arch = "wasm32")]
        let result = {
            let _ = (library_path, source, quality, download_subs, proxy);
            DownloadResult {
                ok: false,
                error: "yt-dlp downloads are only available in the desktop app.".to_owned(),
                item: None,
            }
        };

        serde_json::to_string(&result).unwrap_or_default()
    }
}

#[cfg(all(test, not(target_arch = "wasm32")))]
mod tests {
    use super::*;

    #[test]
    fn parses_ytdlp_progress_line() {
        let line = "[download]  42.5% of ~120.00MiB at  3.20MiB/s ETA 00:18";
        let (pct, speed, eta) = parse_ytdlp_progress_line(line).expect("should parse");
        assert!((pct - 42.5).abs() < 0.01);
        assert_eq!(speed, "3.20MiB/s");
        assert_eq!(eta, "00:18");
    }

    #[test]
    fn detects_subtitle_rate_limit_errors() {
        assert!(is_subtitle_download_error(
            "ERROR: Unable to download video subtitles for 'en': HTTP Error 429: Too Many Requests"
        ));
        assert!(!is_subtitle_download_error(
            "ERROR: Video unavailable"
        ));
    }
}
