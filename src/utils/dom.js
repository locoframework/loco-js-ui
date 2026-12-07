const getUniqInputTypes = (formEl) => {
  const types = Array.from(formEl).map((e) => e.getAttribute("type"));
  return types.filter((v, i, a) => a.indexOf(v) === i);
};

export { getUniqInputTypes };
