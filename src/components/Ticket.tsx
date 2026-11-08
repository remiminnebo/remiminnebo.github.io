/** A short confirmation, printed on a slip at the foot of the page. */
export function Ticket({ message }: { message: string }) {
  return (
    <div className="ticket" role="status">
      <span className="led" data-status="ready" aria-hidden="true" />
      <span className="ticket-text">{message}</span>
    </div>
  );
}
