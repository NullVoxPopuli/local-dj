"use strict";

if (typeof module !== "undefined") {
  module.exports = {
    test_page: "tests/index.html?hidepassed",
    cwd: "dist",
    disable_watching: true,
    launch_in_ci: ["Chrome"],
    launch_in_dev: ["Chrome"],
    browser_start_timeout: 120,
    /**
     * The tests use the real server, with a library of generated songs.
     */
    on_start: {
      command:
        "LOCAL_DJ_FOLDER_DIALOG=off LOCAL_DJ_FILE_MANAGER=off exec node ../server/test/acceptance-server.ts",
      wait_for_text: "acceptance server is ready",
      wait_for_text_timeout: 30000,
    },
    proxies: {
      "/api": { target: "http://localhost:7360" },
    },
    browser_args: {
      Chrome: {
        ci: [
          // --no-sandbox is needed when running Chrome inside a container
          process.env.CI ? "--no-sandbox" : null,
          "--headless",
          "--disable-dev-shm-usage",
          "--disable-software-rasterizer",
          "--mute-audio",
          "--autoplay-policy=no-user-gesture-required",
          "--remote-debugging-port=0",
          "--window-size=1440,900",
        ].filter(Boolean),
      },
    },
  };
}
