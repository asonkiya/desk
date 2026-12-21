import { Action, ActionPanel, Color, Icon, List, closeMainWindow } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { go, tmuxSessions } from "./tmux";

// Every tmux session, always in name order; Enter switches the terminal to it.
// The accessory is the session's Hyper+F key, for learning it.
export default function TmuxSessions() {
  // The cache is shared by the whole extension and keyed by the arguments, so
  // each list names its own: without one, this showed the other list's rows.
  const { data, isLoading } = useCachedPromise(async (_cache: string) => tmuxSessions(), ["tmux sessions"]);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="tmux sessions">
      <List.EmptyView title="No tmux sessions" description="Nothing is running" />
      {(data ?? []).map((s) => (
        <List.Item
          key={s.name}
          title={s.name}
          subtitle={(s.path ?? "").replace(/^\/Users\/[^/]+/, "~")}
          icon={{ source: Icon.Terminal, tintColor: s.attached ? Color.Green : Color.SecondaryText }}
          accessories={[
            { text: `${s.windows} ${s.windows === 1 ? "window" : "windows"}` },
            ...(s.key ? [{ tag: s.key.toUpperCase(), tooltip: `Hyper+F ${s.key.toUpperCase()}` }] : []),
          ]}
          actions={
            <ActionPanel>
              <Action
                title="Switch to Session"
                icon={Icon.Terminal}
                onAction={async () => {
                  await closeMainWindow();
                  await go(s.name);
                }}
              />
              <Action
                title="Open in New Window"
                icon={Icon.Window}
                onAction={async () => {
                  await closeMainWindow();
                  await go(s.name, true);
                }}
              />
              <Action.Open title="Open Folder" target={s.path ?? "/"} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
