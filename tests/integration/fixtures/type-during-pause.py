"""Runs a command in a real pseudo-terminal and types while it waits (shyden-labs/hands-on#165).

The command prints "waiting" and then waits. This types the keys in argv[1] (a Python escape string, such as
"yes\\r" or "\\x03") while it waits, then answers the question that follows ("Answer?") with "no" and Enter, and prints
one line of JSON: whether the command stopped, its exit status, and everything it printed.

    python3 type-during-pause.py 'yes\\r' node script.mjs
"""
import json
import os
import pty
import select
import signal
import sys
import time

keys = sys.argv[1].encode('utf8').decode('unicode_escape').encode('latin-1')
pid, fd = pty.fork()
if pid == 0:
    os.execvp(sys.argv[2], sys.argv[2:])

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


if read_until(b'waiting', 5):
    time.sleep(0.3)
    os.write(fd, keys)
if read_until(b'Answer?', 6):
    os.write(fd, b'no\r')
status = None
end = time.time() + 5
while time.time() < end:
    done, code = os.waitpid(pid, os.WNOHANG)
    if done:
        status = code
        break
    read_until(b'\0', 0.1)
if status is None:
    os.kill(pid, signal.SIGKILL)
    os.waitpid(pid, 0)
print(json.dumps({'stopped': status is not None, 'signalled': status is not None and os.WIFSIGNALED(status), 'printed': seen.decode('utf8', 'replace')}))
