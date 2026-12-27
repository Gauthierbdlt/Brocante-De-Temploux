// Une réponse négative, avec un message que la personne peut lire.
export class Refus extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
