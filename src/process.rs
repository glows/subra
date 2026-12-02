//! Background CLI processes must not open console windows in the desktop app.

use std::ffi::OsStr;
use std::process::Command;

pub(crate) fn background_command(program: impl AsRef<OsStr>) -> Command {
    let mut command = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetConsoleWindow() -> *mut std::ffi::c_void;
    }

    #[test]
    fn console_probe() {
        if std::env::var_os("SUBRA_CONSOLE_PROBE").is_some() {
            assert!(
                unsafe { GetConsoleWindow() }.is_null(),
                "child has a console window"
            );
        }
    }

    #[test]
    fn background_child_has_no_console() {
        let status = background_command(std::env::current_exe().unwrap())
            .args(["console_probe", "--nocapture"])
            .env("SUBRA_CONSOLE_PROBE", "1")
            .status()
            .unwrap();
        assert!(status.success(), "child has a console window");
    }

    #[test]
    fn background_child_preserves_output_and_exit_status() {
        let output = background_command("cmd.exe")
            .args([
                "/D",
                "/C",
                "echo subra-output & echo subra-error 1>&2 & exit /b 7",
            ])
            .output()
            .unwrap();
        assert_eq!(output.status.code(), Some(7));
        assert!(String::from_utf8_lossy(&output.stdout).contains("subra-output"));
        assert!(String::from_utf8_lossy(&output.stderr).contains("subra-error"));
    }
}
