//! Shared downloads for first-run components and speech models.

use std::{fs, path::Path};

pub(crate) fn download_file(
    url: &str,
    part: &Path,
    proxy: &str,
    resume: bool,
) -> Result<(), String> {
    let mut resume = resume && fs::metadata(part).is_ok_and(|m| m.len() > 0);
    loop {
        let mut command = crate::process::background_command("curl");
        command.args([
            "--fail",
            "--location",
            "--silent",
            "--show-error",
            "--connect-timeout",
            "20",
            "--speed-time",
            "30",
            "--speed-limit",
            "1024",
            "--retry",
            "2",
            "--retry-delay",
            "1",
            "--retry-max-time",
            "180",
            "--write-out",
            "\n%{http_code}",
            "--dump-header",
            "-",
        ]);
        if resume {
            command.args(["--continue-at", "-"]);
        }
        command.arg("--output").arg(part);
        if !proxy.trim().is_empty() {
            command.args(["--proxy", proxy.trim()]);
        }
        let output = command
            .arg(url)
            .output()
            .map_err(|e| format!("Cannot start curl: {e}"))?;
        let headers = String::from_utf8_lossy(&output.stdout);
        let range_not_satisfiable = headers.lines().last() == Some("416");
        if resume && range_not_satisfiable {
            let remote_size = headers.lines().rev().find_map(|line| {
                let (name, value) = line.split_once(':')?;
                if name.eq_ignore_ascii_case("content-range") {
                    value.trim().strip_prefix("bytes */")?.parse::<u64>().ok()
                } else {
                    None
                }
            });
            // A previous process may have finished writing but exited before rename.
            if remote_size
                .is_some_and(|size| size > 0 && fs::metadata(part).is_ok_and(|m| m.len() == size))
            {
                return Ok(());
            }
        }
        // Some hosts ignore Range, or the local partial is larger than the remote file.
        // Restart once; never append a complete response to partial data.
        if resume && (matches!(output.status.code(), Some(33 | 36)) || range_not_satisfiable) {
            resume = false;
            continue;
        }
        if !output.status.success() {
            let error = String::from_utf8_lossy(&output.stderr);
            return Err(format!(
                "Download failed ({}): {}. Check your network or proxy and retry; partial downloads are retained.",
                output.status,
                error.trim()
            ));
        }
        return match fs::metadata(part) {
            Ok(meta) if meta.len() > 0 => Ok(()),
            _ => Err(
                "Download returned an empty file. Check your network or proxy and retry.".into(),
            ),
        };
    }
}
