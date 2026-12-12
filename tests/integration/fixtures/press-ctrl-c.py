"""Runs a command in a real pseudo-terminal, as a person's terminal window runs it (shyden-labs/hands-on#87).

It answers the first question with "x" and Enter, waits for the line "running", presses Ctrl-C, and prints one line
of JSON: whether the command stopped within five seconds, and everything it printed.

    python3 press-ctrl-c.py node script.mjs
"""
import json
import os
import pty
import select
import signal
import sys
import time

pid, fd = pty.fork()
if pid == 0:
    os.execvp(sys.argv[1], sys.argv[1:])

seen = b''


def read_until(needle, seconds):
    global seen
    end = time.time() + seconds
    while needle not in seen and time.time() < end:
        ready, _, _ = select.select([fd], [], [], 0.1)
        if ready:
            try:
                seen += os.read(fd, 1024)
            except OSError:
                return False
    return needle in seen


asked = read_until(b'?', 3)
if asked:
    os.write(fd, b'x\r')
running = asked and read_until(b'running', 3)
if running:
    time.sleep(0.5)
    os.write(fd, b'\x03')
stopped = False
end = time.time() + 5
while time.time() < end:
    done, _ = os.waitpid(pid, os.WNOHANG)
    if done:
        stopped = True
        break
    read_until(b'\0', 0.1)
if not stopped:
    os.kill(pid, signal.SIGKILL)
    os.waitpid(pid, 0)
print(json.dumps({'asked': asked, 'running': running, 'stopped': stopped, 'printed': seen.decode('utf8', 'replace')}))
