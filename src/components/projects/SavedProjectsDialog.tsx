"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteProject, listProjects, loadProject, saveProject } from "@/lib/projectStorage";
import { useFloorplanStore } from "@/store/useFloorplanStore";

export function SavedProjectsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [revision, setRevision] = useState(0);
  const projects = useMemo(() => (open ? listProjects() : []), [open, revision]);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (open) return;
    setRenameId(null);
    setConfirmId(null);
    setDeleteId(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  function refresh() {
    setRevision((current) => current + 1);
  }

  function commitRename(id: string) {
    const existing = loadProject(id);
    if (!existing) return;
    const name = renameText.trim() || "Untitled";
    saveProject({ ...existing, name, updatedAt: new Date().toISOString() });
    useFloorplanStore.getState().applyLibraryRename(id);
    setRenameId(null);
    refresh();
  }

  function remove(id: string) {
    deleteProject(id);
    useFloorplanStore.getState().applyLibraryDelete(id);
    setConfirmId(null);
    refresh();
  }

  function requestOpen(id: string) {
    const state = useFloorplanStore.getState();
    if (state.isDirty) {
      setConfirmId(id);
      return;
    }
    openPlan(id);
  }

  function openPlan(id: string) {
    const opened = useFloorplanStore.getState().openSavedProject(id);
    if (!opened) return;
    setConfirmId(null);
    onClose();
    router.push("/studio");
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:p-8" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="saved-projects-title"
        className="my-auto w-full max-w-lg rounded-xl bg-background p-5 text-foreground shadow-xl ring-1 ring-foreground/10"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Library</p>
            <h2 id="saved-projects-title" className="text-lg font-semibold tracking-tight">
              Saved projects
            </h2>
          </div>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        </div>

        {projects.length === 0 ? (
          <p className="mt-6 text-sm text-muted-foreground">No saved plans yet. Save the open drawing from the studio.</p>
        ) : (
          <ul className="mt-4 max-h-[24rem] space-y-2 overflow-y-auto">
            {projects.map((project) => {
              const confirming = confirmId === project.id;
              const deleting = deleteId === project.id;
              const renaming = renameId === project.id;
              return (
                <li key={project.id} className="rounded-xl bg-muted/40 p-3 ring-1 ring-foreground/10">
                  {renaming ? (
                    <form
                      className="flex gap-1.5"
                      onSubmit={(event) => {
                        event.preventDefault();
                        commitRename(project.id);
                      }}
                    >
                      <Input aria-label="Project name" value={renameText} onChange={(event) => setRenameText(event.target.value)} autoFocus />
                      <Button type="submit" size="sm">
                        Rename
                      </Button>
                    </form>
                  ) : (
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{project.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{project.plotSummary}</p>
                      <p className="text-[11px] text-muted-foreground">{formatUpdated(project.updatedAt)}</p>
                    </div>
                  )}
                  {renaming ? null : confirming ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <p className="text-xs text-muted-foreground">Discard unsaved changes and open this plan?</p>
                      <Button type="button" size="sm" onClick={() => openPlan(project.id)}>
                        Open
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmId(null)}>
                        Cancel
                      </Button>
                    </div>
                  ) : deleting ? (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <p className="text-xs text-muted-foreground">Delete this saved plan?</p>
                      <Button type="button" size="sm" variant="destructive" onClick={() => remove(project.id)}>
                        Delete
                      </Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setDeleteId(null)}>
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <Button type="button" size="sm" onClick={() => requestOpen(project.id)}>
                        Load
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setRenameId(project.id);
                          setRenameText(project.name);
                          setConfirmId(null);
                        }}
                      >
                        Rename
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() => {
                          setDeleteId(project.id);
                          setConfirmId(null);
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function formatUpdated(updatedAt: string): string {
  const date = new Date(updatedAt);
  if (Number.isNaN(date.getTime()) || date.getTime() === 0) return "Saved earlier";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(date);
}
