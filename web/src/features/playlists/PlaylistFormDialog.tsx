import { useEffect, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";

import type { Playlist, PlaylistInput } from "../../api/types";
import { Modal } from "../../components/Modal";

type PlaylistFormDialogProps = {
  open: boolean;
  playlist?: Playlist | null;
  busy?: boolean;
  onClose: () => void;
  onSubmit: (input: PlaylistInput) => Promise<void>;
};

export function PlaylistFormDialog({
  open,
  playlist,
  busy = false,
  onClose,
  onSubmit,
}: PlaylistFormDialogProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(playlist?.name ?? "");
    setDescription(playlist?.description ?? "");
    setIsPublic(playlist?.is_public ?? false);
  }, [open, playlist]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || busy) return;
    await onSubmit({
      name: name.trim(),
      description: description.trim(),
      is_public: isPublic,
    });
  };

  return (
    <Modal
      open={open}
      title={playlist ? "Изменить плейлист" : "Новый плейлист"}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="button ghost" onClick={onClose} disabled={busy}>
            Отмена
          </button>
          <button
            type="submit"
            form="playlist-form"
            className="button primary"
            disabled={!name.trim() || busy}
          >
            {busy && <Loader2 size={16} className="spin" />}
            {playlist ? "Сохранить" : "Создать"}
          </button>
        </>
      }
    >
      <form id="playlist-form" className="auth-form" onSubmit={submit}>
        <label className="field">
          <span>Название</span>
          <input
            className="input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
            required
            autoFocus
          />
        </label>
        <label className="field">
          <span>Описание</span>
          <textarea
            className="input textarea"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={500}
            rows={3}
            placeholder="Необязательно"
          />
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(event) => setIsPublic(event.target.checked)}
          />
          <span>
            Публичный плейлист
            <span className="field-hint">
              Виден всем авторизованным пользователям по ссылке.
            </span>
          </span>
        </label>
      </form>
    </Modal>
  );
}
