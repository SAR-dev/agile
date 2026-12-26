import { linkifyText } from "@/lib/feedback/links";

/** Plain post text as React nodes: line breaks kept, `http(s)` links clickable, nothing rendered as HTML. */
export function LinkifiedText({ text }: { text: string }) {
  let offset = 0;
  return (
    <p className="break-words whitespace-pre-wrap [overflow-wrap:anywhere]">
      {linkifyText(text).map((segment) => {
        const key = offset;
        offset += segment.value.length;
        return segment.type === "link" ? (
          <a key={key} href={segment.href} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline">
            {segment.value}
          </a>
        ) : (
          <span key={key}>{segment.value}</span>
        );
      })}
    </p>
  );
}
