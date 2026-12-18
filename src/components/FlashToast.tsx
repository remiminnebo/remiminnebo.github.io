interface FlashToastProps {
  message: string;
}

/** A passing word, said once in the middle of the panel's head and gone. */
export function FlashToast({ message }: FlashToastProps) {
  return (
    <span className="notice" role="status">
      {message.replace(/\n/g, ' ')}
    </span>
  );
}
