import { describe, it, expect } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { useQuery } from "@tanstack/react-query";
import { Providers } from "@/app/providers";

function Probe() {
  const q = useQuery({ queryKey: ["probe"], queryFn: async () => "ok" });
  return <div data-testid="probe">{q.data ?? "loading"}</div>;
}

describe("Providers", () => {
  it("renders children", () => {
    render(
      <Providers>
        <span data-testid="child">hello</span>
      </Providers>,
    );
    expect(screen.getByTestId("child")).toHaveTextContent("hello");
  });

  it("provides a working QueryClient context", async () => {
    render(
      <Providers>
        <Probe />
      </Providers>,
    );
    await waitFor(() =>
      expect(screen.getByTestId("probe")).toHaveTextContent("ok"),
    );
  });
});
