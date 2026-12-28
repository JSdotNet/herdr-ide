// The order a run follows when its repository commits no .devbook/factory.json: delivery's
// resources/factory/lanes.json, copied without its $schema since a mod reads only its own folder.
// After a devbook update, copy it again and name the new release here: factory.test.mjs fails until then.

export const RELEASE = "1.52.0";

export const BUILT_IN = {
  "start": [
    "update-base",
    "scope"
  ],
  "lanes": {
    "feature": {
      "name": "Feature",
      "flow": "flow-code",
      "kinds": [
        "feature",
        "create",
        "refactor",
        "config",
        "dependency",
        "project"
      ],
      "first": "plan",
      "steps": {
        "plan": {
          "phase": "phase-plan",
          "when": {
            "kinds": [
              "create"
            ]
          },
          "next": {
            "planned": "implement",
            "revise-scope": "scope",
            "skipped": "implement"
          }
        },
        "implement": {
          "phase": "phase-implement",
          "next": {
            "built": "review",
            "revise-scope": "scope"
          }
        },
        "review": {
          "phase": "phase-review",
          "budget": 3,
          "next": {
            "clean": "build-test",
            "next-slice": "implement",
            "blockers": "implement"
          }
        },
        "build-test": {
          "phase": "phase-build-test",
          "next": "verify"
        },
        "verify": {
          "phase": "phase-verify",
          "next": "spec-check"
        },
        "spec-check": {
          "phase": "phase-spec-check",
          "next": "ready"
        },
        "ready": {
          "check": "ready",
          "budget": 2,
          "next": {
            "ready": "personal-validation",
            "missing": "implement"
          }
        },
        "personal-validation": {
          "gate": "personal-validation",
          "next": {
            "approve": "create-pr",
            "revise": "implement",
            "decline": "summary"
          }
        },
        "create-pr": {
          "phase": "phase-create-pr",
          "next": "report-back"
        },
        "report-back": {
          "phase": "phase-report-back",
          "next": "summary"
        },
        "summary": {
          "phase": "phase-summary",
          "next": null
        }
      }
    },
    "bug": {
      "name": "Bug",
      "flow": "flow-code",
      "kinds": [
        "defect"
      ],
      "first": "implement",
      "steps": {
        "implement": {
          "phase": "phase-implement",
          "next": {
            "built": "review",
            "revise-scope": "scope"
          }
        },
        "review": {
          "phase": "phase-review",
          "budget": 3,
          "next": {
            "clean": "build-test",
            "next-slice": "implement",
            "blockers": "implement"
          }
        },
        "build-test": {
          "phase": "phase-build-test",
          "next": "verify"
        },
        "verify": {
          "phase": "phase-verify",
          "next": "spec-check"
        },
        "spec-check": {
          "phase": "phase-spec-check",
          "next": "ready"
        },
        "ready": {
          "check": "ready",
          "budget": 2,
          "next": {
            "ready": "personal-validation",
            "missing": "implement"
          }
        },
        "personal-validation": {
          "gate": "personal-validation",
          "next": {
            "approve": "create-pr",
            "revise": "implement",
            "decline": "summary"
          }
        },
        "create-pr": {
          "phase": "phase-create-pr",
          "next": "report-back"
        },
        "report-back": {
          "phase": "phase-report-back",
          "next": "summary"
        },
        "summary": {
          "phase": "phase-summary",
          "next": null
        }
      }
    },
    "spec": {
      "name": "Spec",
      "flow": "flow-spec",
      "kinds": [
        "architecture",
        "domain",
        "tech",
        "design",
        "ai"
      ],
      "first": "drafting",
      "steps": {
        "drafting": {
          "phase": "phase-drafting",
          "next": {
            "drafted": "check-review",
            "revise-scope": "scope"
          }
        },
        "check-review": {
          "phase": "phase-check-review",
          "next": "ready"
        },
        "ready": {
          "check": "ready",
          "budget": 2,
          "next": {
            "ready": "personal-validation",
            "missing": "drafting"
          }
        },
        "personal-validation": {
          "gate": "personal-validation",
          "next": {
            "approve": "create-pr",
            "revise": "drafting",
            "decline": "summary"
          }
        },
        "create-pr": {
          "phase": "phase-create-pr",
          "next": "report-back"
        },
        "report-back": {
          "phase": "phase-report-back",
          "next": "summary"
        },
        "summary": {
          "phase": "phase-summary",
          "next": null
        }
      }
    }
  }
};
