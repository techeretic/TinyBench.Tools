import Icon from './Icon';

/**
 * The plain statement every network tool shows near its URL/connect form (user decision,
 * 2026-12-05): requests go only where the user points them, straight from the browser.
 */
export default function NetworkNote({ what = 'requests' }: { what?: string }) {
  return (
    <p className="net-note" data-testid="network-note">
      <Icon name="network" size={15} />
      <span>Sends {what} only to the address you enter, straight from your browser. Nothing else is sent, nothing in the background, and there is no proxy.</span>
    </p>
  );
}
