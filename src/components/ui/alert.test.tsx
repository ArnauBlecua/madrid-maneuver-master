import { createRef } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Alert, AlertDescription, AlertTitle } from "./alert";

afterEach(cleanup);

describe("Alert", () => {
  it("renders with default variant and role alert", () => {
    const ref = createRef<HTMLDivElement>();
    const { container, getByRole } = render(
      <Alert ref={ref}>
        <AlertTitle>Falta leve</AlertTitle>
        <AlertDescription>No señalizar con la suficiente antelación.</AlertDescription>
      </Alert>,
    );

    const alert = getByRole("alert");
    expect(alert).toBeInTheDocument();
    expect(ref.current).toBe(alert);
    expect(container.firstChild).toHaveClass("bg-background");
  });

  it("renders with destructive variant for serious faults", () => {
    const { container } = render(
      <Alert variant="destructive">
        <AlertTitle>Falta eliminatoria</AlertTitle>
        <AlertDescription>Saltarse un semáforo en rojo o señal de STOP.</AlertDescription>
      </Alert>,
    );

    expect(container.firstChild).toHaveClass("border-destructive/50");
    expect(container.firstChild).toHaveClass("text-destructive");
  });
});

describe("AlertTitle", () => {
  it("renders a heading and forwards its ref to that heading", () => {
    const ref = createRef<HTMLHeadingElement>();
    const { getByRole } = render(<AlertTitle ref={ref}>Atención</AlertTitle>);
    const heading = getByRole("heading", { name: "Atención" });

    expect(heading.tagName).toBe("H5");
    expect(ref.current).toBe(heading);
  });
});

describe("AlertDescription", () => {
  it("renders a div and forwards its ref to that div", () => {
    const ref = createRef<HTMLDivElement>();
    const { getByText } = render(<AlertDescription ref={ref}>Detalles</AlertDescription>);
    const description = getByText("Detalles");

    expect(description.tagName).toBe("DIV");
    expect(ref.current).toBe(description);
  });
});
