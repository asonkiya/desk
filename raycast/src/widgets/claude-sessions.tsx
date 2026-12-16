import { Action, ActionPanel, Color, Icon, Widget, closeMainWindow } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";

import { ago, focus, sessions, type Session } from "../claude";

const DAY = 86_400_000;

// Working (blue), finished and waiting for you (green), untouched for a day (grey).
function status(s: Session) {
  if (s.busy) return { label: "Working", color: Color.Blue, icon: Icon.CircleProgress50 };
  if (Date.now() - s.since < DAY) return { label: "Waiting for you", color: Color.Green, icon: Icon.CheckCircle };
  return { label: "Idle", color: Color.SecondaryText, icon: Icon.Circle };
}

export default function ClaudeSessions() {
  const { data, isLoading, revalidate } = useCachedPromise(async (_cache: string) => sessions(), ["claude"]);

  // While the card is on screen, keep it current.
  useEffect(() => {
    const timer = setInterval(revalidate, 5000);
    return () => clearInterval(timer);
  }, [revalidate]);

  return (
    <Widget.List isLoading={isLoading} layout={Widget.List.Layout.Rows}>
      <Widget.EmptyState title="No Claude Code sessions" subtitle="Nothing is running" />
      {(data ?? []).map((s) => {
        const st = status(s);
        // A row is a third of the card at most: the name gets all of it but the
        // time, the dot says which state, and the last message is in the tooltips.
        return (
          <Widget.List.Item
            key={s.pid}
            id={String(s.pid)}
            title={s.name}
            icon={{ value: { source: st.icon, tintColor: st.color }, tooltip: st.label }}
            accessories={[{ text: { value: ago(s.since), color: st.color }, tooltip: s.said ?? s.cwd }]}
            actions={
              <ActionPanel>
                {s.tmux && (
                  <Action
                    title="Go to Session"
                    icon={Icon.Terminal}
                    onAction={async () => {
                      await closeMainWindow();
                      await focus(s.tmux!);
                    }}
                  />
                )}
                {s.tmux && (
                  <Action
                    title="Open in New Window"
                    icon={Icon.Window}
                    onAction={async () => {
                      await closeMainWindow();
                      await focus(s.tmux!, true);
                    }}
                  />
                )}
                <Action.Open title="Open Folder" target={s.cwd} />
                <Action.CopyToClipboard title="Copy Session ID" content={s.id} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
