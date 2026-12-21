import { Action, ActionPanel, Color, Icon, Widget, closeMainWindow } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { go, tmuxSessions } from "../tmux";

// Every tmux session in name order, so a session keeps its place while the
// set is the same; the letter is its Hyper+F key. Click one to switch to it.
export default function TmuxSessions() {
  const { data, isLoading } = useCachedPromise(async (_cache: string) => tmuxSessions(), ["tmux sessions"]);

  return (
    <Widget.List isLoading={isLoading} layout={Widget.List.Layout.Rows}>
      <Widget.EmptyState title="No tmux sessions" subtitle="Nothing is running" />
      {(data ?? []).map((s) => (
        <Widget.List.Item
          key={s.name}
          id={s.name}
          title={s.name}
          icon={{ source: Icon.Terminal, tintColor: s.attached ? Color.Green : Color.SecondaryText }}
          accessories={s.key ? [{ text: s.key.toUpperCase(), tooltip: `Hyper+F ${s.key.toUpperCase()}` }] : []}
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
    </Widget.List>
  );
}
