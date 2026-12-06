interface NoteHeadingProps {
  title: string;
  description?: string;
}

export function NoteHeading({ title, description }: NoteHeadingProps) {
  const trimmedDescription = description?.trim();

  return (
    <div>
      <h1 className="note-hero-title text-balance font-bold tracking-tight text-ink">
        {title}
      </h1>
      {trimmedDescription ? (
        <p className="mt-2 text-base leading-relaxed text-muted sm:text-[1.0625rem]">
          {trimmedDescription}
        </p>
      ) : null}
    </div>
  );
}
