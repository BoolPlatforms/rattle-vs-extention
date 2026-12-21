# Resolve your first goal

In the standalone AnTT starter, change the final `x` in `src/Lib.antt` to `?goal` and save. Choose **Verify Project…** in that folder.

```antt
identity : (A : Type 0) → A → A
identity A x = ?goal
```

Select the goal in **Verification** to visit the source. The context contains `x` of type `A`, exactly what the checker needs. Replace `?goal` with `x`, save and check again.

Open **Problems** for diagnostics and **Inspect Last Result** for evidence. Pending means a check is in progress. Failed means the check failed. Unverified means there is no current conclusive result. Verified applies only to the checked scope.
