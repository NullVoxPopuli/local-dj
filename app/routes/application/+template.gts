import { Shell } from "nvp.ui/shell";

<template>
  {{! Shell keeps the theme class on <body> in step with the ThemeToggle. }}
  <Shell>
    {{outlet}}
  </Shell>
</template>
