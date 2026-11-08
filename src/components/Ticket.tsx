/** A short confirmation, printed like a ticket stub at the foot of the page. */
export function Ticket({ message }: { message: string }) {
  return (
    <div className="ticket" role="status">
      <span className="ticket-stub" aria-hidden="true">
        Admit one
      </span>
      <span className="ticket-text">{message}</span>
    </div>
  );
}
