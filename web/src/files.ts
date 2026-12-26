import { useEffect, useRef, useState } from 'react';
import { addFile } from './api';

/** What the file window offers. The factory checks every file again. */
export const FILE_TYPES = '.png,.jpg,.jpeg,.webp,.gif,.glb,.mp3,.wav,.ogg,.ttf,.otf,.woff2';
export const FILE_INPUT = 'add-files';

export const isPicture = (name: string) => /\.(png|jpe?g|webp|gif)$/i.test(name);

/** Opens the file window of the chat from anywhere on the page. */
export const chooseFiles = () => document.getElementById(FILE_INPUT)?.click();

export type Attachment = {
  id: number;
  file: File;
  /** Shows a picture before it is sent. */
  preview: string | null;
};

let nextId = 0;

/** Files waiting to go out with the next message. */
export function useAttachments() {
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  /** The names of files the project already has, by attachment. */
  const sent = useRef(new Map<number, string>());

  const add = (files: Iterable<File>) => {
    const added = [...files].map((file) => ({
      id: nextId++,
      file,
      preview: isPicture(file.name) ? URL.createObjectURL(file) : null,
    }));
    setAttachments((before) => [...before, ...added]);
  };

  const drop = (gone: Attachment[]) => {
    for (const { preview } of gone) if (preview) URL.revokeObjectURL(preview);
    setAttachments((before) => before.filter((one) => !gone.includes(one)));
  };

  /** Sends the files one by one. After a problem, those already sent are not sent again. */
  const upload = async (projectId: string) => {
    const names: string[] = [];
    for (const { id, file } of attachments) {
      // oxlint-disable-next-line no-await-in-loop -- keeps their order, and stops at the first problem
      const name = sent.current.get(id) ?? (await addFile(projectId, file));
      sent.current.set(id, name);
      names.push(name);
    }
    return names;
  };

  return { attachments, add, remove: (one: Attachment) => drop([one]), clear: () => drop(attachments), upload };
}

/** Accepts files dropped anywhere on the page. Returns whether some are being dragged over it. */
export function useFileDrop(onFiles: (files: FileList) => void) {
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files');
    const over = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setDragging(true);
    };
    const leave = (event: DragEvent) => {
      // Without a related target, the mouse left the window.
      if (!event.relatedTarget) setDragging(false);
    };
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setDragging(false);
      onFiles(event.dataTransfer!.files);
    };
    addEventListener('dragover', over);
    addEventListener('dragleave', leave);
    addEventListener('drop', drop);
    return () => {
      removeEventListener('dragover', over);
      removeEventListener('dragleave', leave);
      removeEventListener('drop', drop);
    };
  });
  return dragging;
}
