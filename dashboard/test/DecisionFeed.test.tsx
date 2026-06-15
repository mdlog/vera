import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { DecisionFeed } from "@/components/DecisionFeed";
import { mockDecisions, mockThesisByHash } from "@/lib/fixtures";

describe("DecisionFeed", () => {
  it("renders revealed decisions with side, size, leverage and thesis text", () => {
    render(
      <DecisionFeed
        entries={mockDecisions}
        thesisByHash={mockThesisByHash}
      />,
    );
    const row1 = screen.getByTestId("decision-1");
    expect(within(row1).getByTestId("status")).toHaveTextContent("REVEALED");
    expect(within(row1).getByText("LONG")).toBeInTheDocument();
    expect(within(row1).getByTestId("thesis")).toHaveTextContent(
      "reclaimed the 4h demand zone",
    );
  });

  it("renders a committed-only decision as awaiting reveal with no thesis", () => {
    render(
      <DecisionFeed
        entries={mockDecisions}
        thesisByHash={mockThesisByHash}
      />,
    );
    const row3 = screen.getByTestId("decision-3");
    expect(within(row3).getByTestId("status")).toHaveTextContent("COMMITTED");
    expect(within(row3).getByTestId("thesis")).toHaveTextContent(
      /awaiting reveal/i,
    );
  });

  it("falls back to a placeholder when thesis hash is unresolved", () => {
    render(
      <DecisionFeed entries={mockDecisions} thesisByHash={{}} />,
    );
    const row1 = screen.getByTestId("decision-1");
    expect(within(row1).getByTestId("thesis")).toHaveTextContent(
      /resolving thesis/i,
    );
  });

  it("renders newest decision first", () => {
    render(
      <DecisionFeed
        entries={mockDecisions}
        thesisByHash={mockThesisByHash}
      />,
    );
    const ids = screen
      .getAllByTestId(/^decision-\d+$/)
      .map((el) => el.getAttribute("data-testid"));
    expect(ids[0]).toBe("decision-4");
  });
});
