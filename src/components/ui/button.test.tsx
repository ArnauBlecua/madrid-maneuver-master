import { createRef } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Button } from "./button";

afterEach(cleanup);

describe("Button", () => {
  it("renders with default properties and handles clicks", () => {
    const handleClick = vi.fn();
    const { getByRole } = render(<Button onClick={handleClick}>Iniciar Examen</Button>);
    const button = getByRole("button", { name: "Iniciar Examen" });

    expect(button).toBeInTheDocument();
    expect(button.getAttribute("type")).toBe("button");
    fireEvent.click(button);
    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  it("applies variant and size styles correctly", () => {
    const { getByRole } = render(
      <Button variant="destructive" size="sm">
        Cancelar
      </Button>,
    );
    const button = getByRole("button", { name: "Cancelar" });

    expect(button.className).toContain("bg-destructive");
    expect(button.className).toContain("h-8");
  });

  it("forwards ref to the native button element", () => {
    const ref = createRef<HTMLButtonElement>();
    render(<Button ref={ref}>Conducir</Button>);

    expect(ref.current).toBeInstanceOf(HTMLButtonElement);
    expect(ref.current?.textContent).toBe("Conducir");
  });

  it("cannot be clicked when disabled", () => {
    const handleClick = vi.fn();
    const { getByRole } = render(
      <Button disabled onClick={handleClick}>
        Desactivado
      </Button>,
    );
    const button = getByRole("button", { name: "Desactivado" });

    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(handleClick).not.toHaveBeenCalled();
  });
});
