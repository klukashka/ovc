import { type ReactElement, type ReactNode, useMemo } from 'react';

import { parseMarkdown } from './parse.ts';
import type { BlockNode, InlineNode } from './syntax.ts';

function renderInline(nodes: readonly InlineNode[]): ReactNode[] {
  return nodes.map((node, index) => {
    switch (node.kind) {
      case 'text':
        return node.text;
      case 'break':
        return <br key={index} />;
      case 'code':
        return (
          <code key={index} className="rounded-sm bg-hover px-1 font-mono text-small">
            {node.text}
          </code>
        );
      case 'emphasis':
        return <em key={index}>{renderInline(node.children)}</em>;
      case 'strong':
        return (
          <strong key={index} className="font-semibold">
            {renderInline(node.children)}
          </strong>
        );
      case 'link':
        return (
          <a
            key={index}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-accent-text underline [overflow-wrap:anywhere]"
          >
            {renderInline(node.children)}
          </a>
        );
    }
  });
}

function renderBlock(block: BlockNode, index: number): ReactElement {
  switch (block.kind) {
    case 'table':
      return (
        <div key={index} className="min-w-0 max-w-full overflow-x-auto rounded-md border border-border">
          <table className="w-full border-collapse text-start text-small whitespace-normal break-normal tablet:text-body">
            <thead className="bg-hover">
              <tr>
                {block.rows[0]?.map((cell, j) => (
                  <th
                    scope="col"
                    key={j}
                    dir="auto"
                    className="border-e border-border px-2 py-2 text-start align-top font-semibold last:border-e-0 tablet:px-3"
                  >
                    {renderInline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.slice(1).map((row, i) => (
                <tr key={i} className="border-t border-border">
                  {row.map((cell, j) => (
                    <td
                      key={j}
                      dir="auto"
                      className="border-e border-border px-2 py-2 align-top last:border-e-0 tablet:px-3"
                    >
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'paragraph':
      return (
        <p key={index} dir="auto" className="[overflow-wrap:anywhere]">
          {renderInline(block.content)}
        </p>
      );
    case 'code_block':
      return (
        <pre key={index} dir="ltr" className="overflow-x-auto rounded-sm bg-hover p-3 font-mono text-small">
          <code>{block.text}</code>
        </pre>
      );
    case 'unordered_list':
      return (
        <ul key={index} className="list-disc ps-6">
          {block.items.map((item, itemIndex) => (
            <li key={itemIndex} dir="auto" className="[overflow-wrap:anywhere]">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
    case 'ordered_list':
      return (
        <ol key={index} start={block.start} className="list-decimal ps-6">
          {block.items.map((item, itemIndex) => (
            <li key={itemIndex} dir="auto" className="[overflow-wrap:anywhere]">
              {renderInline(item)}
            </li>
          ))}
        </ol>
      );
  }
}

export function Markdown({
  source,
  promptTables = false,
}: {
  readonly source: string;
  readonly promptTables?: boolean;
}): ReactElement {
  const blocks = useMemo(() => parseMarkdown(source, promptTables), [source, promptTables]);
  return <div className="flex min-w-0 max-w-running-text flex-col gap-3">{blocks.map(renderBlock)}</div>;
}
