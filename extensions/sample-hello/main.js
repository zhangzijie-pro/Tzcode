export function activate(api) {
  api.registerCommand('sample.hello', () => {
    api.notify('Hello from Sample Hello extension!');
  });
  return { dispose() {} };
}
