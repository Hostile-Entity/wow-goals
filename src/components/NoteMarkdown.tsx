import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

export function NoteMarkdown({ text }: { text: string }) {
  return (
    <div className="note-markdown">
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ children, href }) => (
            <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
          ),
        }}
        allowedElements={[
          "h1", "h2", "h3", "h4", "h5", "h6", "p", "strong", "em", "ul", "ol", "li", "a", "code", "pre", "br", "blockquote",
        ]}
        unwrapDisallowed
      >
        {text}
      </Markdown>
    </div>
  );
}
