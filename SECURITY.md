# Security policy

LocalCrypt is a single-page tool that encrypts and decrypts text and files in the browser. It has not had an independent security review, see the "Security status" section of the [README](README.md).

## Reporting a problem

Please report security problems privately, not in a public issue:

1. Open the **Security** tab of this repository.
2. Choose **Report a vulnerability** (GitHub private vulnerability reporting).

Useful details: what you did, what you expected, what happened, the browser and version, and, if it concerns the file format, a small sample file with its password. Use throwaway data, never real secrets.

## What counts

In scope: flaws in how the page encrypts, decrypts, derives keys, handles the file format (v2, v3, v4 and the legacy format), or protects against the leaks the README says it prevents, such as a network request leaving the page.

Out of scope: weak passwords, malware or browser extensions on your own machine, and problems in a hosted copy that are caused by the host rather than by the code in this repository.

## Supported versions

Only the latest version on the default branch is supported. Older file formats are kept readable, but are not written any more.
