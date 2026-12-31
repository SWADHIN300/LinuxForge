// Only render canned responses. No shell, subprocess, or network transport.
function answer(line) {
  const [command, ...args] = line.trim().split(/\s+/);
  switch (command) {
    case '': return '';
    case 'help': return 'Try pwd, ls, whoami, id, uname -a, echo, date, clear or exit.';
    case 'pwd': return '/';
    case 'ls': return 'bin  dev  etc  home  proc  tmp  usr  var';
    case 'whoami': return 'nobody';
    case 'id': return 'uid=65534(nobody) gid=65534(nogroup)';
    case 'uname': return args.includes('-a') ? 'Linux practice 6.6.0 x86_64 GNU/Linux' : 'Linux';
    case 'echo': return args.join(' ');
    case 'date': return new Date().toUTCString();
    case 'clear': return '\x1b[2J\x1b[H';
    default: return command + ' is unavailable in practice mode. Type help.';
  }
}

const sessions = new Map();

export function terminal(container, session, method, input = '') {
  if (method === 'DELETE') {
    sessions.delete(session);
    return { closed: true };
  }
  if (container?.status !== 'running') throw new Error('Start the container first.');
  if (!session) {
    const token = crypto.randomUUID();
    sessions.set(token, { id: container.id, line: '', welcome: true });
    return { session: token };
  }
  const shell = sessions.get(session);
  if (shell?.id !== container.id) return { closed: true };
  let output = shell.welcome ? 'Practice terminal. Type help for commands.\r\n$ ' : '';
  shell.welcome = false;
  for (const key of input.replaceAll('\r\n', '\r')) {
    if (key === '\r' || key === '\n' || key === '\x04') {
      output += '\r\n';
      if (shell.line.trim() === 'exit' || key === '\x04') {
        sessions.delete(session);
        return { output, closed: true };
      }
      const reply = answer(shell.line);
      output += (reply ? reply + '\r\n' : '') + '$ ';
      shell.line = '';
    } else if (key === '\x03') {
      shell.line = '';
      output += '^C\r\n$ ';
    } else if (key === '\x7f' || key === '\b') {
      if (shell.line) output += '\b \b';
      shell.line = shell.line.slice(0, -1);
    } else if (key >= ' ' && shell.line.length < 1024) {
      shell.line += key;
      output += key;
    }
  }
  return { output, closed: false };
}
