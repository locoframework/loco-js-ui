const path = require("path");

module.exports = {
  mode: "production",
  devtool: "source-map",
  entry: "./src/index.js",
  output: {
    path: path.resolve(__dirname, "dist"),
    filename: "loco-ui.js",
    library: { name: "LocoUI", type: "umd" },
    clean: true,
  },
};
