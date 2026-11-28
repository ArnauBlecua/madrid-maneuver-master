import { createRef } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./alert-dialog";

afterEach(cleanup);

describe("AlertDialog component", () => {
  it("opens alert dialog when trigger is clicked and displays title and description", () => {
    const { getByRole, queryByRole } = render(
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <button type="button">Reiniciar examen</button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Seguro que deseas reiniciar?</AlertDialogTitle>
            <AlertDialogDescription>
              Se perderán todas las faltas y el progreso del examen actual.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction>Confirmar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>,
    );

    // Initial state: dialog is closed
    expect(queryByRole("alertdialog")).not.toBeInTheDocument();

    // Click trigger to open
    fireEvent.click(getByRole("button", { name: "Reiniciar examen" }));

    const dialog = getByRole("alertdialog");
    expect(dialog).toBeInTheDocument();
    expect(getByRole("heading", { name: "¿Seguro que deseas reiniciar?" })).toBeInTheDocument();
    expect(
      getByRole("button", { name: "Confirmar" }),
    ).toBeInTheDocument();
    expect(
      getByRole("button", { name: "Cancelar" }),
    ).toBeInTheDocument();
  });

  it("closes alert dialog when Cancel button is clicked", () => {
    const { getByRole, queryByRole } = render(
      <AlertDialog defaultOpen>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Abandonar práctica</AlertDialogTitle>
            <AlertDialogDescription>Volverás al menú principal.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Volver</AlertDialogCancel>
            <AlertDialogAction>Salir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>,
    );

    expect(getByRole("alertdialog")).toBeInTheDocument();
    const cancelBtn = getByRole("button", { name: "Volver" });
    fireEvent.click(cancelBtn);

    expect(queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("forwards ref to AlertDialogTitle, AlertDialogDescription, Action and Cancel", () => {
    const titleRef = createRef<HTMLHeadingElement>();
    const descRef = createRef<HTMLParagraphElement>();
    const actionRef = createRef<HTMLButtonElement>();
    const cancelRef = createRef<HTMLButtonElement>();

    render(
      <AlertDialog defaultOpen>
        <AlertDialogContent>
          <AlertDialogTitle ref={titleRef}>Título de prueba</AlertDialogTitle>
          <AlertDialogDescription ref={descRef}>Descripción de prueba</AlertDialogDescription>
          <AlertDialogAction ref={actionRef}>Aceptar</AlertDialogAction>
          <AlertDialogCancel ref={cancelRef}>Rechazar</AlertDialogCancel>
        </AlertDialogContent>
      </AlertDialog>,
    );

    expect(titleRef.current).toBeInstanceOf(HTMLHeadingElement);
    expect(descRef.current).toBeInstanceOf(HTMLParagraphElement);
    expect(actionRef.current).toBeInstanceOf(HTMLButtonElement);
    expect(cancelRef.current).toBeInstanceOf(HTMLButtonElement);
  });
});
