/** @jest-environment @happy-dom/jest-environment */
import { UI, connect } from "../src/index";

const { Form } = UI;
const wire = {};
connect({ getLocale: () => "en", loco: { getWire: () => wire }, I18n: {} });

class Comment {
  static attributes = { author: {}, text: {}, pinned: {}, emotion: {} };

  constructor(attrs = {}) {
    Object.assign(this, { id: null, author: "", text: "", pinned: false });
    Object.assign(this, { emotion: 0, errors: null, save: jest.fn() });
    Object.assign(this, attrs);
  }

  getIdentity() {
    return "Comment";
  }

  getAttrRemoteName(name) {
    return name === "text" ? "body" : name;
  }

  assignAttr(name, val) {
    this[name] = val;
  }

  isInvalid() {
    this.errors = this.author ? null : { author: ["can't be blank"] };
    return this.errors !== null;
  }
}

const render = (formId = "new_comment") => {
  document.head.innerHTML = '<meta name="csrf-token" content="tkn">';
  document.body.innerHTML = `
    <form id="${formId}" action="/comments" method="POST">
      <p data-attr="author">
        <input type="text" name="author" />
        <span class="errors" data-for="author"></span>
      </p>
      <p data-attr="body">
        <textarea name="body"></textarea>
        <span class="errors" data-for="body"></span>
      </p>
      <div data-attr="pinned">
        <input type="hidden" name="pinned" value="0" />
        <input type="checkbox" name="pinned" value="1" />
      </div>
      <div data-attr="emotion">
        <input type="radio" name="emotion" value="-1" />
        <input type="radio" name="emotion" value="0" />
        <input type="radio" name="emotion" value="1" />
      </div>
      <input type="text" name="keep" data-loco-not-clear="true" />
      <span class="errors" data-for="base"></span>
      <input type="submit" value="Save" />
    </form>`;
};

const $ = (sel) => document.querySelector(sel);
const submitBtn = () => $('[type="submit"]');
const submit = () =>
  $("form").dispatchEvent(new Event("submit", { cancelable: true }));
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

beforeEach(() => {
  jest.useFakeTimers();
  delete wire.token;
  render();
});

afterEach(() => jest.useRealTimers());

describe("finding the form", () => {
  it("uses new_<identity> for a new object", () => {
    const form = new Form({ for: new Comment() });
    expect(form.form).toBe($("form"));
    expect(form.submitVal).toEqual("Save");
  });

  it("uses edit_<identity>_<id> for a persisted object", () => {
    render("edit_comment_7");
    expect(new Form({ for: new Comment({ id: 7 }) }).form).toBe($("form"));
  });

  it("uses an explicit id", () => {
    render("custom");
    expect(new Form({ id: "custom" }).form).toBe($("form"));
  });

  it("does nothing when the form is missing", () => {
    document.body.innerHTML = "";
    const form = new Form({ for: new Comment() });
    expect(form.form).toBeNull();
    expect(() => form.render()).not.toThrow();
  });
});

describe("#fill", () => {
  const comment = new Comment({
    author: "Tom",
    text: "Hi",
    pinned: true,
    emotion: 1,
  });

  it("fills form elements with object's attributes", () => {
    new Form({ for: comment }).render();
    expect($("[name=author]").value).toEqual("Tom");
    expect($("[name=body]").value).toEqual("Hi");
    expect($("[type=checkbox]").checked).toBe(true);
    expect($("[name=emotion]:checked").value).toEqual("1");
  });

  it("fills a single attribute", () => {
    new Form({ for: comment }).fill("author");
    expect($("[name=author]").value).toEqual("Tom");
    expect($("[name=body]").value).toEqual("");
  });

  it("returns null without an object", () => {
    expect(new Form({ id: "new_comment" }).fill()).toBeNull();
  });
});

describe("initObj", () => {
  it("assigns attributes from form elements", () => {
    $("[name=author]").value = "Ann";
    $("[name=body]").value = "Yo";
    $('[name=emotion][value="-1"]').checked = true;
    const comment = new Comment({ author: "Tom", pinned: true });
    new Form({ for: comment, initObj: true }).render();
    expect(comment).toMatchObject({
      author: "Ann",
      text: "Yo",
      pinned: "0",
      emotion: "-1",
    });
  });

  it("takes a checkbox value when checked", () => {
    $("[type=checkbox]").checked = true;
    const comment = new Comment();
    new Form({ for: comment, initObj: true }).render();
    expect(comment.pinned).toEqual("1");
  });
});

describe("submitting with an object", () => {
  it("renders front-end validation errors", () => {
    const callbackFailure = jest.fn();
    const comment = new Comment();
    new Form({ for: comment, callbackFailure }).render();
    submit();
    expect(comment.save).not.toHaveBeenCalled();
    expect(callbackFailure).toHaveBeenCalled();
    expect($(".errors[data-for=author]").textContent).toEqual("can't be blank");
    expect($(".errors[data-for=author]").style.display).toEqual("block");
    expect(submitBtn().value).toEqual("Invalid data");
    expect(submitBtn().classList).toContain("failure");
    jest.advanceTimersByTime(1000);
    expect(submitBtn().classList).not.toContain("failure");
    expect(submitBtn().value).toEqual("Save");
  });

  it("handles success", async () => {
    const callbackActive = jest.fn();
    const callbackSuccess = jest.fn();
    const comment = new Comment({ author: "Tom" });
    comment.save.mockResolvedValue({
      ok: true,
      data: { id: 1 },
      flash: { success: "Created!" },
      access_token: "abc",
    });
    new Form({ for: comment, callbackActive, callbackSuccess }).render();
    submit();
    expect(callbackActive).toHaveBeenCalled();
    expect(submitBtn().value).toEqual("Sending...");
    expect(submitBtn().classList).toContain("active");
    await flush();
    expect(submitBtn().classList).not.toContain("active");
    expect(submitBtn().classList).toContain("success");
    expect(submitBtn().value).toEqual("Created!");
    expect(callbackSuccess).toHaveBeenCalledWith({ id: 1 });
    expect(wire.token).toEqual("abc");
  });

  it("ignores submits while a request is in progress", () => {
    const comment = new Comment({ author: "Tom" });
    comment.save.mockReturnValue(new Promise(() => {}));
    new Form({ for: comment }).render();
    submit();
    submit();
    expect(comment.save).toHaveBeenCalledTimes(1);
  });

  it("clears a new object's form after success", async () => {
    const comment = new Comment({ author: "Tom" });
    comment.save.mockResolvedValue({ ok: true });
    new Form({ for: comment }).render();
    $("[name=keep]").value = "kept";
    submit();
    await flush();
    expect(submitBtn().value).toEqual("Success");
    jest.advanceTimersByTime(5000);
    expect(submitBtn().value).toEqual("Save");
    expect(submitBtn().classList).not.toContain("success");
    expect($("[name=author]").value).toEqual("");
    expect($("[name=keep]").value).toEqual("kept");
  });

  it("keeps a persisted object's form after success", async () => {
    render("edit_comment_7");
    const comment = new Comment({ id: 7, author: "Tom" });
    comment.save.mockResolvedValue({ ok: true });
    new Form({ for: comment }).render();
    submit();
    await flush();
    jest.advanceTimersByTime(5000);
    expect($("[name=author]").value).toEqual("Tom");
  });

  it("renders back-end errors", async () => {
    const callbackFailure = jest.fn();
    const comment = new Comment({ author: "Tom" });
    comment.save.mockImplementation(async () => {
      comment.errors = { text: ["too short"], base: ["Nope"] };
      return { ok: false };
    });
    new Form({ for: comment, callbackFailure }).render();
    submit();
    await flush();
    expect(callbackFailure).toHaveBeenCalled();
    expect($(".errors[data-for=body]").textContent).toEqual("too short");
    expect($(".errors[data-for=base]").textContent).toEqual("Nope");
    expect(submitBtn().value).toEqual("Invalid data");
  });

  it("handles a connection error", async () => {
    const comment = new Comment({ author: "Tom" });
    comment.save.mockRejectedValue(new Error("offline"));
    new Form({ for: comment }).render();
    submit();
    await flush();
    expect(submitBtn().value).toEqual("Connection Error");
    expect(submitBtn().classList).toContain("failure");
    jest.advanceTimersByTime(3000);
    expect(submitBtn().value).toEqual("Save");
    expect(submitBtn().classList).not.toContain("failure");
  });
});

describe("submitting without an object", () => {
  let xhr;

  beforeEach(() => {
    window.XMLHttpRequest = jest.fn(() => {
      xhr = { open: jest.fn(), setRequestHeader: jest.fn(), send: jest.fn() };
      return xhr;
    });
    new Form({ id: "new_comment" }).render();
    submit();
  });

  const respond = (status, body) =>
    xhr.onload({ target: { status, response: JSON.stringify(body) } });

  it("sends the form via XHR", () => {
    expect(xhr.open).toHaveBeenCalledWith("POST", "/comments.json");
    expect(xhr.setRequestHeader).toHaveBeenCalledWith("X-CSRF-Token", "tkn");
    expect(xhr.send.mock.calls[0][0]).toBeInstanceOf(FormData);
  });

  it("handles success", () => {
    $("[name=author]").value = "Tom";
    respond(200, { ok: true });
    expect(submitBtn().value).toEqual("Success");
    jest.advanceTimersByTime(5000);
    expect($("[name=author]").value).toEqual("");
  });

  it("renders errors from the response", () => {
    respond(200, { ok: false, errors: { author: ["taken"] } });
    expect($(".errors[data-for=author]").textContent).toEqual("taken");
  });

  it("handles a server error", () => {
    respond(500, {});
    expect(submitBtn().value).toEqual("Connection Error");
  });

  it("handles a network error", () => {
    xhr.onerror();
    expect(submitBtn().value).toEqual("Connection Error");
  });
});
