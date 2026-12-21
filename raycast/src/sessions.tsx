import { Action, ActionPanel, Color, Icon, List, closeMainWindow } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { ago, focus, sessions } from "./claude";

// The same rows as the widget, as a command: search by name, Enter to go there.
export default function Sessions() {
  const { data, isLoading } = useCachedPromise(async (_cache: string) => sessions(), ["claude"]);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Claude Code sessions">
      <List.EmptyView title="No Claude Code sessions" description="Nothing is running" />
      {(data ?? []).map((s) => (
        <List.Item
          key={s.pid}
          title={s.name}
          subtitle={s.said ?? s.cwd}
          icon={
            s.asking
              ? { source: Icon.QuestionMarkCircle, tintColor: Color.Orange }
              : s.busy
                ? { source: Icon.CircleProgress50, tintColor: Color.Blue }
                : { source: Icon.CheckCircle, tintColor: Color.Green }
          }
          accessories={[
            { text: s.asking ? `needs you: ${s.asking}` : s.busy ? `working ${ago(s.since)}` : `${ago(s.since)} ago` },
          ]}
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
      ))}
    </List>
  );
}
