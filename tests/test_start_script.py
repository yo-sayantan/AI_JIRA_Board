#!/usr/bin/env python3
"""scripts/start-jira-board.sh → ensure_docker: with Docker stopped it used to run macOS's `open -a Docker` everywhere and
tell a Linux or Windows user "Docker Desktop is not installed". Each platform must get its own, accurate next step.

Runs the real script with a fake `docker` (always failing, so the script stops at the Docker check and touches nothing)
and a fake `uname` first on PATH."""
import os
import shutil
import stat
import subprocess
import tempfile
import unittest

SCRIPT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "scripts", "start-jira-board.sh")
BASH = shutil.which("bash") or "/bin/bash"


class EnsureDocker(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="start-test-")
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.bin = os.path.join(self.tmp, "bin")
        os.makedirs(self.bin)
        self.tool("uname", 'case "$1" in -r) echo "$FAKE_UNAME_R" ;; *) echo "$FAKE_UNAME_S" ;; esac')
        # The script needs dirname before the check; link the real one so a PATH of only fakes still works.
        os.symlink(shutil.which("dirname") or "/usr/bin/dirname", os.path.join(self.bin, "dirname"))

    def tool(self, name, body):
        path = os.path.join(self.bin, name)
        with open(path, "w", encoding="utf-8") as f:
            f.write(f"#!/bin/sh\n{body}\n")
        os.chmod(path, os.stat(path).st_mode | stat.S_IXUSR)

    def run_script(self, system, release="", only_fakes=False):
        env = {
            "PATH": self.bin if only_fakes else f"{self.bin}:/usr/bin:/bin",
            "HOME": self.tmp,
            "FAKE_UNAME_S": system,
            "FAKE_UNAME_R": release,
        }
        return subprocess.run([BASH, SCRIPT], capture_output=True, text=True, timeout=30, env=env, stdin=subprocess.DEVNULL)

    def stopped_docker(self, message="Cannot connect to the Docker daemon at unix:///var/run/docker.sock."):
        self.tool("docker", f'echo "{message}" >&2; exit 1')

    def test_linux_with_the_daemon_stopped_says_how_to_start_it(self):
        self.stopped_docker()
        self.tool("systemctl", "exit 0")
        r = self.run_script("Linux", "6.8.0-generic")
        self.assertEqual(r.returncode, 1)
        self.assertIn("sudo systemctl start docker", r.stderr)
        self.assertNotIn("Docker Desktop is not installed", r.stdout + r.stderr)

    def test_linux_without_permission_on_the_socket_names_the_docker_group(self):
        self.stopped_docker("permission denied while trying to connect to the Docker daemon socket")
        r = self.run_script("Linux", "6.8.0-generic")
        self.assertEqual(r.returncode, 1)
        self.assertIn("docker group", r.stderr)

    def test_wsl_points_at_docker_desktop_on_windows(self):
        self.stopped_docker()
        r = self.run_script("Linux", "5.15.153.1-microsoft-standard-WSL2")
        self.assertEqual(r.returncode, 1)
        self.assertIn("Start Docker Desktop on Windows", r.stderr)
        self.assertIn("WSL integration", r.stderr)

    def test_windows_git_bash_says_start_docker_desktop(self):
        self.stopped_docker()
        r = self.run_script("MINGW64_NT-10.0-19045")
        self.assertEqual(r.returncode, 1)
        self.assertIn("Docker Desktop is not running", r.stderr)
        self.assertNotIn("not installed", r.stderr)

    def test_macos_still_starts_docker_desktop(self):
        self.stopped_docker()
        self.tool("open", "exit 1")  # Docker Desktop missing: open -a Docker fails
        r = self.run_script("Darwin")
        self.assertEqual(r.returncode, 1)
        self.assertIn("Starting Docker Desktop", r.stdout)
        self.assertIn("Docker Desktop is not installed", r.stderr)

    def test_no_docker_at_all_says_install_it(self):
        r = self.run_script("Linux", only_fakes=True)
        self.assertEqual(r.returncode, 1)
        self.assertIn("Docker is not installed", r.stderr)


if __name__ == "__main__":
    unittest.main()
