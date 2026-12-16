import { expect, it } from "vitest";
import Piece from "../models/game/piece";
import gameService from "./gameService";

it("allows a jump over an opponent but not a teammate", () => {
  const board = Array.from({ length: 8 }, () => new Array<Piece>(8));
  board[2][0] = new Piece("host", "Regular");
  board[3][1] = new Piece("host", "Regular");
  expect(gameService.hasValidMoves(2, 0, board, true)).toBe(false);

  board[3][1] = new Piece("guest", "Regular");
  expect(gameService.hasValidMoves(2, 0, board, true)).toBe(true);
});

it("allows only a king to move backwards from the far edge", () => {
  const board = Array.from({ length: 8 }, () => new Array<Piece>(8));
  board[0][0] = new Piece("guest", "Regular");
  expect(gameService.hasValidMoves(0, 0, board, false)).toBe(false);

  board[0][0] = new Piece("guest", "King");
  expect(gameService.hasValidMoves(0, 0, board, false)).toBe(true);
});
