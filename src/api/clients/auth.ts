import { CurrentUserSchema, TokenSchema, UserSchema } from '../contracts.ts';
import type { ApiHttp } from '../http.ts';
import type { RequestBody } from '../types.ts';

export type RegisterInput = RequestBody<'auth-register'>;
export type LoginInput = RequestBody<'auth-login'>;

export class AuthClient {
  readonly #http: ApiHttp;

  constructor(http: ApiHttp) {
    this.#http = http;
  }

  /** POST /register: 201 with the new user. */
  register(body: RegisterInput) {
    return this.#http.send({
      method: 'POST',
      path: '/register',
      body,
      expectStatus: 201,
      schema: UserSchema,
    });
  }

  /** POST /login: 200 with a JWT. */
  login(body: LoginInput) {
    return this.#http.send({
      method: 'POST',
      path: '/login',
      body,
      expectStatus: 200,
      schema: TokenSchema,
    });
  }

  /** GET /user: the user who owns the token. */
  currentUser() {
    return this.#http.send({
      method: 'GET',
      path: '/user',
      expectStatus: 200,
      schema: CurrentUserSchema,
    });
  }
}
