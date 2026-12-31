export function Heading({ title, lead }: { title: string; lead?: string }) {
  return (
    <div>
      <h1 className="text-xl leading-tight font-bold tracking-[-0.03em]">{title}</h1>
      {lead && <p className="mt-2 text-soft">{lead}</p>}
    </div>
  );
}
