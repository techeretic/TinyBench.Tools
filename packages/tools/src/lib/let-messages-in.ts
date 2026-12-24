/**
 * Lets a busy worker read the messages waiting for it, such as "cancel". Awaiting a model on the
 * processor isn't enough: its promises settle before the next message is looked at, so a loop of
 * them runs to the end first. (A timer would do, but browsers slow repeated timers down.)
 */
export const letMessagesIn = () => new Promise<void>((resolve) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); resolve(); };
  port2.postMessage(null);
});
