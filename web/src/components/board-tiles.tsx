import { Folder } from "lucide-react";
import type { Board, BoardButton, VocabularySet } from "../../../shared/data";
import { Press, symbolUrl } from "../ui";

/** A board to choose from inside an editor: every tile in its familiar row and column. */
export function BoardTiles({
  board,
  set,
  onPick,
}: {
  board: Board;
  set: VocabularySet;
  onPick(button: BoardButton): void;
}) {
  const buttons = new Map(board.buttons.map((button) => [button.id, button]));
  return (
    <div className="scroll-x">
      <div
        className="grid gap-1"
        style={{
          gridTemplateColumns: `repeat(${board.grid.columns}, minmax(48px, 1fr))`,
        }}
      >
        {board.grid.order.flatMap((row, rowIndex) =>
          row.map((id, column) => {
            const key = `${rowIndex}-${column}`;
            const button = id === null ? undefined : buttons.get(id);
            const link = button?.load_board?.id;
            if (!button || button.action || (link && !set.boards[link]))
              return <div key={key} />;
            const label =
              button.label || button.vocalization || button.character || "";
            return (
              <Press
                key={key}
                aria-label={link ? `Open ${label}` : `Choose ${label}`}
                onPress={() => onPick(button)}
                style={{
                  backgroundColor: button.background_color ?? "white",
                  borderColor: button.border_color ?? "#697669",
                }}
                className="flex min-h-20 flex-col items-center justify-center gap-1 rounded-lg border-2 p-0.5 active:opacity-60"
              >
                {!!button.image_id && (
                  <img
                    alt=""
                    src={symbolUrl(button.image_id)}
                    className="h-11 w-full object-contain"
                    loading="lazy"
                    decoding="async"
                  />
                )}
                {!!link && <Folder size={16} color="#111" fill="white" />}
                <span className="rounded bg-white px-0.5 text-center text-sm font-semibold leading-4 text-black [overflow-wrap:anywhere]">
                  {label}
                </span>
              </Press>
            );
          }),
        )}
      </div>
    </div>
  );
}
