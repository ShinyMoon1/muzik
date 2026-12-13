import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import App from "./App";

const USER = vi.hoisted(() => ({
  id: "user-1",
  username: "admin",
  email: "admin@example.com",
  email_verified: true,
  display_name: "admin",
  role: "admin" as const,
  theme: "dark" as const,
  pending_email: null,
}));

vi.mock("./api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./api/client")>();
  return {
    ...actual,
    api: {
      ...actual.api,
      me: vi.fn().mockRejectedValue(
        new actual.ApiError(401, "unauthorized", "Требуется вход"),
      ),
      login: vi.fn().mockResolvedValue({ user: USER }),
      favoriteIds: vi.fn().mockResolvedValue({ ids: [] }),
      favorites: vi.fn().mockResolvedValue({
        tracks: [],
        total: 0,
        limit: 100,
        offset: 0,
      }),
      stats: vi.fn().mockResolvedValue({
        tracks: 0,
        total_bytes: 0,
        favorites: 0,
        playlists: 0,
        listened: 0,
        users: 1,
      }),
      tracks: vi.fn().mockResolvedValue({
        tracks: [],
        total: 0,
        limit: 100,
        offset: 0,
      }),
      recommendations: vi.fn().mockResolvedValue({
        tracks: [],
        total: 0,
        limit: 30,
        offset: 0,
      }),
      playlists: vi.fn().mockResolvedValue({ playlists: [] }),
      history: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    },
  };
});

describe("App", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.dataset.theme = "dark";
  });

  it("shows the login form and enters an empty library", async () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", { name: "Вход в muzik" }),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Логин или email"), {
      target: { value: "admin" },
    });
    fireEvent.change(screen.getByLabelText("Пароль"), {
      target: { value: "correct-horse-battery" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Войти" }));

    expect(
      await screen.findByRole("heading", { name: "admin" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Библиотека пока пуста")).toBeInTheDocument();
    expect(screen.getAllByText("admin").length).toBeGreaterThan(0);
  });
});
