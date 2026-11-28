import { createRef } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { AlertDescription, AlertTitle } from "./alert";

afterEach(cleanup);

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
