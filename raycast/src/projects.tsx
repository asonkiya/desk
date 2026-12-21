import { Action, ActionPanel, Color, Icon, List, closeMainWindow, showToast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { hide, open, projects, scan } from "./registry";

// Every project in the registry, always in name order. Enter goes to its tmux
// session, starting it first when it is not running (green: it is).
export default function Projects() {
  const { data, isLoading, revalidate } = useCachedPromise(async (_cache: string) => projects(), ["projects"]);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Projects">
      <List.EmptyView title="No projects" description="Rescan to fill the registry" />
      {(data ?? []).map((p) => (
        <List.Item
          key={p.path}
          title={p.name}
          subtitle={p.path}
          keywords={[p.session]}
          icon={{ source: Icon.Folder, tintColor: p.live ? Color.Green : Color.SecondaryText }}
          accessories={[
            ...(p.session !== p.name ? [{ text: p.session }] : []),
            ...(p.key ? [{ tag: p.key.toUpperCase(), tooltip: `Hyper+F ${p.key.toUpperCase()}` }] : []),
          ]}
          actions={
            <ActionPanel>
              <Action
                title={p.live ? "Switch to Session" : "Start Session"}
                icon={Icon.Terminal}
                onAction={async () => {
                  await closeMainWindow();
                  await open(p);
                }}
              />
              <Action
                title="Open in New Window"
                icon={Icon.Window}
                onAction={async () => {
                  await closeMainWindow();
                  await open(p, true);
                }}
              />
              <Action.ShowInFinder path={p.path.replace(/^~/, process.env.HOME ?? "~")} />
              <Action
                title="Hide Project"
                icon={Icon.EyeDisabled}
                shortcut={{ modifiers: ["ctrl"], key: "x" }}
                onAction={() => {
                  hide(p.path);
                  revalidate();
                }}
              />
              <Action
                title="Rescan for New Projects"
                icon={Icon.ArrowClockwise}
                shortcut={{ modifiers: ["cmd"], key: "r" }}
                onAction={async () => {
                  const added = scan();
                  await showToast({ title: added ? `Added ${added}` : "Nothing new" });
                  revalidate();
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
