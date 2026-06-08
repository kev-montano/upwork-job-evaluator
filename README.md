# Upwork Job Evaluator

A lightweight web tool designed to help evaluate and filter Upwork job postings based on relevance and fit. Built to streamline the process of reviewing job opportunities at scale.

## Features

- Loads and displays a curated list of Upwork job postings
- Interactive evaluation interface for scoring and filtering jobs
- Built with a component-driven architecture for easy extensibility

## Tech Stack

- **Framework:** Astro
- **UI Components:** React (client-side islands)
- **Language:** TypeScript
- **Styling:** Tailwind CSS + shadcn/ui
- **Package Manager:** pnpm

## Getting Started

```bash
# Install dependencies
pnpm install

# Run development server
pnpm dev
```

Open [http://localhost:4321](http://localhost:4321) in your browser.

## Project Structure

```
/
├── public/
├── src/
│   ├── components/    # React UI components
│   ├── data/          # Job postings JSON data
│   ├── lib/           # Utility functions
│   ├── pages/         # Astro page routes
│   └── styles/        # Global styles
└── package.json
```
