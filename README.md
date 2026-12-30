# Adobe Demo Builder for VS Code

Create, run and share Adobe Commerce demos from Visual Studio Code.

## What it does

- **Guided setup**: a wizard builds a demo from a brand, a Commerce backend and a storefront.
- **Edge Delivery storefronts**: creates the repository and the content, then publishes them.
- **Integrations**: deploys API Mesh and App Builder apps to your own Adobe projects.
- **Datapacks**: fills a Commerce store with sample data, and takes it out again.
- **Reset and reuse**: put a demo back to its start, copy it, or hand it to a teammate.
- **AI ready**: each project comes with the context, skills and tools an AI agent needs.

## Requirements

- Visual Studio Code 1.84 or higher
- An Adobe account with access to the Commerce and App Builder products you want to demo
- A GitHub account, for Edge Delivery storefronts

Demo Builder checks for the other tools it needs, such as Node.js and the Adobe I/O CLI, and
offers to install them.

## Install

1. Download the `.vsix` file from the newest release.
2. Open the Command Palette (`Cmd+Shift+P` on a Mac).
3. Run `Extensions: Install from VSIX...` and pick the file.
4. Reload VS Code if it asks.

After that, Demo Builder tells you when there is a new version.

## Start

1. Open Demo Builder from the activity bar.
2. Create a project and follow the wizard.
3. Open the project's dashboard to start, publish, configure or reset it.

## Help

- Run `Demo Builder: Diagnostics` from the Command Palette for a full check of your setup.
- The `Demo Builder: Debug Logs` output channel has the details of each step.
- Report a problem on the repository's Issues page. Leave out passwords, keys and customer names.
