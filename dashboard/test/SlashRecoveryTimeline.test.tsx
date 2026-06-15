import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { SlashRecoveryTimeline } from "@/components/SlashRecoveryTimeline";
import { mockTimeline } from "@/lib/fixtures";

describe("SlashRecoveryTimeline", () => {
  it("renders every arc step in order with label and detail", () => {
    render(<SlashRecoveryTimeline steps={mockTimeline} />);
    const items = screen.getAllByTestId(/^timeline-step-/);
    expect(items.map((el) => el.getAttribute("data-kind"))).toEqual([
      "commit",
      "violation",
      "slash",
      "claim",
      "payout",
      "amend",
      "recover",
    ]);
    expect(screen.getByText("Bond slashed")).toBeInTheDocument();
    expect(
      screen.getByText("1.00 MNT slashed by objective rule (no admin)"),
    ).toBeInTheDocument();
  });

  it("marks slash and violation steps as danger and recover as accent", () => {
    render(<SlashRecoveryTimeline steps={mockTimeline} />);
    expect(
      screen.getByTestId("timeline-step-slash").getAttribute("data-tone"),
    ).toBe("danger");
    expect(
      screen.getByTestId("timeline-step-recover").getAttribute("data-tone"),
    ).toBe("accent");
    expect(
      screen.getByTestId("timeline-step-commit").getAttribute("data-tone"),
    ).toBe("neutral");
  });

  it("renders an empty state when there are no steps", () => {
    render(<SlashRecoveryTimeline steps={[]} />);
    expect(screen.getByTestId("timeline-empty")).toBeInTheDocument();
  });
});
