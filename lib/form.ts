export type FormState = {
  error?: string;
  message?: string;
  link?: string;
};

export const EMPTY_FORM: FormState = {};

export class ServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ServiceError";
  }
}
