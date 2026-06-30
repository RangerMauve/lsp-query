/** The answer to everything */
export const ANSWER = 42;

export interface User {
  name: string;
  age: number;
}

export function greet(name: string): string {
  return `Hello, ${name}!`;
}

export class Calculator {
  add(a: number, b: number): number {
    return a + b;
  }
}
