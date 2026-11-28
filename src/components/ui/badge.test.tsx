import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Badge } from "./badge";

afterEach(cleanup);

describe("Badge", () => {
  it("renders with default badge variant", () => {
    const { getByText } = render(<Badge>APTO</Badge>);
    const badge = getByText("APTO");

    expect(badge).toBeInTheDocument();
    expect(badge.className).toContain("bg-primary");
  });

  it("supports secondary, destructive and outline variants", () => {
    const { rerender, getByText } = render(<Badge variant="destructive">NO APTO</Badge>);
    let badge = getByText("NO APTO");
    expect(badge.className).toContain("bg-destructive");

    rerender(<Badge variant="secondary">Práctica</Badge>);
    badge = getByText("Práctica");
    expect(badge.className).toContain("bg-secondary");

    rerender(<Badge variant="outline">Circuito</Badge>);
    badge = getByText("Circuito");
    expect(badge.className).toContain("text-foreground");
  });
});
