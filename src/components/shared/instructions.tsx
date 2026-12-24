/** Recipe instructions as shown to the owner, to employees and on paper. */
export function Instructions({ items }: { items: [title: string, text: string | null | undefined][] }) {
  const filled = items.filter(([, text]) => text);
  if (filled.length === 0) return null;
  return (
    <div className="space-y-4">
      {filled.map(([title, text]) => (
        <div key={title} className="break-inside-avoid">
          <h3 className="font-semibold">{title}</h3>
          <p className="mt-1 max-w-prose leading-relaxed whitespace-pre-line">{text}</p>
        </div>
      ))}
    </div>
  );
}
