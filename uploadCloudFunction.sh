set -e

for functionName in beadProcessor dbSetup adminApi; do
  "${installPath}" cloud functions deploy --e "${envId}" --n "${functionName}" --r --project "${projectPath}"
done
