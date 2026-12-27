// Stand-in for RunUAT BuildCookRun: writes an archive that says which configuration and sources it came from.
use std::{env, fs, io::Write, path::PathBuf, process::exit, thread::sleep, time::Duration};
const ROOT: &str = "C:\\fake\\uat";
fn esc(s: &str) -> String { s.replace('\\', "\\\\").replace('"', "\\\"") }
fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    let val = |k: &str| args.iter().find_map(|a| a.strip_prefix(k)).map(|v| v.trim_matches('"').to_string()).unwrap_or_default();
    let (project, config, platform, archive) = (val("-project="), val("-clientconfig="), val("-platform="), val("-archivedirectory="));
    let dir = PathBuf::from(&project).parent().unwrap().to_path_buf();
    let sources = fs::read_to_string(dir.join("Content").join("branch.txt")).unwrap_or_default().trim().to_string();
    let ini = fs::read_to_string(dir.join("Config").join("DefaultGame.ini")).unwrap_or_default();
    let version = ini.lines().find_map(|l| l.trim().strip_prefix("ProjectVersion=")).unwrap_or("").to_string();
    let mut f = fs::OpenOptions::new().create(true).append(true).open(format!("{ROOT}\\calls.jsonl")).unwrap();
    writeln!(f, "{{\"project\":\"{}\",\"config\":\"{config}\",\"platform\":\"{platform}\",\"archive\":\"{}\",\"sources\":\"{sources}\",\"version\":\"{version}\"}}", esc(&project), esc(&archive)).unwrap();
    let slow = fs::read_to_string(format!("{ROOT}\\slow-ms")).ok().and_then(|s| s.trim().parse().ok()).unwrap_or(120u64);
    println!("Running AutomationTool..."); println!("********** BUILD COMMAND STARTED **********");
    for i in 0..10 { println!("LogCook: Display: Cooked packages {} Packages Remain {} Total 1000", i * 100, 1000 - i * 100); sleep(Duration::from_millis(slow)); }
    if fs::read_to_string(format!("{ROOT}\\fail")).is_ok_and(|c| c.trim() == config || c.trim() == "all") {
        println!("LogCook: Error: Missing asset /Game/Maps/Arena"); println!("AutomationTool exiting with ExitCode=25 (Error_UnknownCookFailure)"); exit(25);
    }
    let out = PathBuf::from(&archive).join("Windows");
    fs::create_dir_all(out.join("EggSmash").join("Content").join("Paks")).unwrap();
    fs::write(out.join("EggSmash.exe"), b"MZ fake").unwrap(); fs::write(out.join("EggSmash").join("Content").join("Paks").join("pakchunk0.pak"), vec![7u8; 200_000]).unwrap();
    fs::write(out.join("build-info.json"), format!("{{\"config\":\"{config}\",\"sources\":\"{sources}\",\"version\":\"{version}\"}}")).unwrap();
    println!("********** ARCHIVE COMMAND COMPLETED **********"); println!("BUILD SUCCESSFUL"); println!("AutomationTool exiting with ExitCode=0 (Success)");
}
