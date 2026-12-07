import Deps from "../deps";
import { getUniqInputTypes } from "../utils/dom";

class Form {
  constructor(opts = {}) {
    this.formId = opts.id;
    this.obj = opts.for;
    this.initObj = Boolean(opts.initObj);
    this.callbackSuccess = opts.callbackSuccess;
    this.callbackFailure = opts.callbackFailure;
    this.callbackActive = opts.callbackActive;
    this.form = this._findForm();
    this.submit = null;
    this.submitVal = null;
    if (this.form != null)
      this.submit = this.form.querySelector('[type="submit"]');
    if (this.submit != null) this.submitVal = this.submit.value;
    this.locale = Deps.getLocale();
  }

  getObj() {
    return this.obj;
  }

  render() {
    if (this.initObj) {
      this._assignAttribs();
      this._handle();
    } else if (this.form != null) {
      this.fill();
      this._handle();
    }
  }

  fill(attr = null) {
    if (this.obj == null) return null;
    if (this.obj.constructor.attributes == null) return null;
    const attributes =
      attr != null ? { [attr]: null } : this.obj.constructor.attributes;
    for (const name of Object.keys(attributes)) {
      const remoteName = this.obj.getAttrRemoteName(name);
      const query = this.form.querySelector(`[data-attr=${remoteName}]`);
      if (query === null) continue;
      const formEl = query.querySelectorAll("input,textarea,select");
      if (formEl.length === 0) continue;
      if (formEl.length === 1) {
        formEl[0].value = this.obj[name];
        continue;
      }
      const uniqInputTypes = getUniqInputTypes(formEl);
      if (uniqInputTypes.length === 1 && uniqInputTypes[0] === "radio") {
        const radioEl = Array.from(formEl).find(
          (e) => e.value === String(this.obj[name]),
        );
        if (radioEl != null) {
          radioEl.checked = true;
          continue;
        }
      }
      if (
        formEl[0].getAttribute("type") !== "hidden" &&
        formEl[formEl.length - 1].getAttribute("type") !== "checkbox"
      )
        continue;
      formEl[formEl.length - 1].checked = Boolean(this.obj[name]);
    }
  }

  _findForm() {
    if (this.formId != null) return document.getElementById(`${this.formId}`);
    if (this.obj != null) {
      const objName = this.obj.getIdentity().toLowerCase();
      if (this.obj.id != null)
        return document.getElementById(`edit_${objName}_${this.obj.id}`);
      return document.getElementById(`new_${objName}`);
    }
  }

  _handle() {
    this.form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!this._canBeSubmitted()) return;
      if (this.obj == null) {
        this._submitForm();
        return;
      }
      this._assignAttribs();
      this._hideErrors();
      if (this.obj.isInvalid()) {
        this._renderErrors();
        if (this.callbackFailure != null) this.callbackFailure();
        return;
      }
      this._submittingForm(false);
      const clearForm = this.obj.id == null;
      this.obj
        .save()
        .then((data) => {
          this._alwaysAfterRequest();
          if (data.ok) {
            this._handleSuccess(data, clearForm);
          } else {
            if (this.callbackFailure != null) this.callbackFailure();
            this._renderErrors();
          }
        })
        .catch(() => this._connectionError());
    });
  }

  _canBeSubmitted() {
    if (this.submit == null) return true;
    return !["active", "success", "failure"].some((c) =>
      this.submit.classList.contains(c),
    );
  }

  _submitForm() {
    this._submittingForm();
    const url = this.form.getAttribute("action") + ".json";
    const data = new FormData(this.form);
    const req = new XMLHttpRequest();
    req.open("POST", url);
    req.setRequestHeader(
      "X-CSRF-Token",
      document.querySelector("meta[name='csrf-token']")?.content,
    );
    req.onload = (e) => {
      this._alwaysAfterRequest();
      if (this.submit != null) this.submit.blur();
      if (e.target.status >= 200 && e.target.status < 400) {
        const resp = JSON.parse(e.target.response);
        if (resp.ok) {
          this._handleSuccess(
            resp,
            this.form.getAttribute("method") === "POST",
          );
        } else {
          this._renderErrors(resp.errors);
        }
      } else if (e.target.status >= 500) {
        this._connectionError();
      }
    };
    req.onerror = () => {
      this._alwaysAfterRequest();
      if (this.submit != null) this.submit.blur();
      this._connectionError();
    };
    req.send(data);
  }

  _handleSuccess(data, clearForm = true) {
    const val = data.flash?.success ?? Deps.I18n[this.locale].ui.form.success;
    if (this.submit != null) {
      this.submit.classList.add("success");
      this.submit.value = val;
    }
    if (data.access_token != null) Deps.wire.token = data.access_token;
    if (this.callbackSuccess != null) {
      if (data.data != null) this.callbackSuccess(data.data);
      else this.callbackSuccess();
      return;
    }
    setTimeout(() => {
      if (this.submit != null) {
        this.submit.disabled = false;
        this.submit.classList.remove("success");
        this.submit.value = this.submitVal;
      }
      const selector = ":not([data-loco-not-clear=true])";
      if (clearForm) {
        const nodes = this.form.querySelectorAll(
          `input:not([type='submit'])${selector}, textarea${selector}`,
        );
        for (const node of nodes) node.value = "";
      }
    }, 5000);
  }

  _renderErrors(remoteErrors = null) {
    if (this.obj != null && this.obj.errors == null) return;
    if (this.obj == null && remoteErrors == null) return;
    const data = remoteErrors != null ? remoteErrors : this.obj.errors;
    for (const [attrib, errors] of Object.entries(data)) {
      const remoteName =
        this.obj != null ? this.obj.getAttrRemoteName(attrib) : attrib;
      if (remoteName != null && attrib !== "base") {
        // be aware of invalid elements's nesting e.g. "div" inside of "p"
        const query = this.form.querySelector(`[data-attr=${remoteName}]`);
        if (query === null) continue;
        const nodes = query.querySelectorAll(`.errors[data-for=${remoteName}]`);
        if (nodes.length === 0) continue;
        for (const node of nodes) node.textContent = errors[0];
        continue;
      }
      if (attrib === "base" && errors.length > 0) {
        const nodes = document.querySelectorAll(".errors[data-for='base']");
        if (nodes.length === 1) nodes[0].textContent = errors[0];
        else if (this.submit != null) this.submit.value = errors[0];
      }
    }
    if (this.submit != null) {
      if (
        this.submit.value === this.submitVal ||
        this.submit.value === Deps.I18n[this.locale].ui.form.sending
      )
        this.submit.value = Deps.I18n[this.locale].ui.form.errors.invalid_data;
      this.submit.classList.add("failure");
    }
    this._showErrors();
    setTimeout(() => {
      if (this.submit != null) {
        this.submit.disabled = false;
        this.submit.classList.remove("failure");
        this.submit.value = this.submitVal;
      }
      for (const node of this.form.querySelectorAll(
        "input.invalid, textarea.invalid, select.invalid",
      ))
        node.classList.remove("invalid");
    }, 1000);
  }

  _assignAttribs() {
    if (this.obj.constructor.attributes == null) return null;
    for (const name of Object.keys(this.obj.constructor.attributes)) {
      const remoteName = this.obj.getAttrRemoteName(name);
      const query = this.form.querySelector(`[data-attr=${remoteName}]`);
      if (query === null) continue;
      const formEl = query.querySelectorAll("input,textarea,select");
      if (formEl.length === 0) continue;
      if (formEl.length === 1) {
        this.obj.assignAttr(name, formEl[0].value);
        continue;
      }
      const uniqInputTypes = getUniqInputTypes(formEl);
      if (uniqInputTypes.length === 1 && uniqInputTypes[0] === "radio") {
        const radioEl = Array.from(formEl).find((e) => e.checked === true);
        if (radioEl != null) {
          this.obj.assignAttr(name, radioEl.value);
          continue;
        }
      }
      if (
        formEl[0].getAttribute("type") !== "hidden" &&
        formEl[formEl.length - 1].getAttribute("type") !== "checkbox"
      )
        continue;
      const last = formEl[formEl.length - 1];
      this.obj.assignAttr(
        name,
        last.checked === true ? last.value : formEl[0].value,
      );
    }
  }

  _hideErrors() {
    for (const e of this.form.querySelectorAll(".errors")) {
      if (e.textContent.trim().length > 0) {
        e.textContent = "";
        e.style.display = "none";
      }
    }
  }

  _showErrors() {
    for (const e of this.form.querySelectorAll(".errors")) {
      if (e.textContent.trim().length > 0) e.style.display = "block";
    }
  }

  _submittingForm(hideErrors = true) {
    if (this.submit != null) {
      this.submit.classList.remove("success", "failure");
      this.submit.classList.add("active");
      this.submit.value = Deps.I18n[this.locale].ui.form.sending;
    }
    if (this.callbackActive != null) this.callbackActive();
    if (hideErrors) this._hideErrors();
  }

  _connectionError() {
    if (this.submit == null) return;
    this.submit.classList.remove("active");
    this.submit.classList.add("failure");
    this.submit.value = Deps.I18n[this.locale].ui.form.errors.connection;
    setTimeout(() => {
      this.submit.disabled = false;
      this.submit.classList.remove("failure");
      this.submit.value = this.submitVal;
    }, 3000);
  }

  _alwaysAfterRequest() {
    if (this.submit == null) return;
    this.submit.classList.remove("active");
  }
}

export default Form;
