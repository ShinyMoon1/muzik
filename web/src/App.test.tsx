import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import App from "./App";

vi.mock("./api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./api/client")>();
  return {
    ...actual,
    api: {
      ...actual.api,
      me: vi.fn().mockRejectedValue(
        new actual.ApiError(401, "unauthorized", "Требуется вход"),
      ),
      login: vi.fn().mockResolvedValue({
        user: { id: "user-1", username: "admin" },
      }),
      favoriteIds: vi.fn().mockResolvedValue({ ids: [] }),
      stats: vi.fn().mockResolvedValue({ tracks: 0, total_bytes: 0, favorites: 0 }),
      tracks: vi.fn().mockResolvedValue({
        tracks: [],
        total: 0,
        limit: 100,
        offset: 0,
      }),
    },
  };
});

describe("App", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("shows the login form and enters an empty library", async () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <App />
      </MemoryRouter>,
    );

    expect(
      await screen.findByRole("heading", { name: "Вход в библиотеку" }),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Имя пользователя"), {
      target: { value: "admin" },
    });
    fireEvent.change(screen.getByLabelText("Пароль"), {
      target: { value: "correct-horse-battery" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Войти" }));

    expect(
      await screen.findByRole("heading", { name: "Моя музыка" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Библиотека пока пуста")).toBeInTheDocument();
    expect(screen.getByText("admin")).toBeInTheDocument();
  });
});
