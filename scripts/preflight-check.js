const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const root = path.resolve(__dirname, '..')

const requiredFiles = [
  'project.config.json',
  'miniprogram/app.js',
  'miniprogram/pages/create/create.js',
  'miniprogram/pages/mine/mine.js',
  'miniprogram/pages/result/result.js',
  'miniprogram/services/localPatternGenerator.js',
  'miniprogram/services/cloudSetup.js',
  'cloudfunctions/dbSetup/index.js',
  'cloudfunctions/beadProcessor/index.js',
  'cloudfunctions/adminApi/index.js',
  'cloudfunctions/imageSegmenter/index.js',
  'cloudfunctions/contentSecurity/index.js',
  'admin-server/server.js',
  'tests/localPatternGenerator.test.js'
]

const expectedCollections = [
  'generation_tasks',
  'user_patterns',
  'user_profiles',
  'app_announcements',
  'experience_events',
  'feedback_items',
  'api_configs',
  'palette_colors',
  'safety_items',
  'logs'
]

function main() {
  section('Required files')
  requiredFiles.forEach(assertFileExists)

  section('Cloud collection lists')
  assertCollectionList('miniprogram/services/cloudSetup.js', 'const COLLECTIONS', expectedCollections)
  assertCollectionList('cloudfunctions/dbSetup/index.js', 'const COLLECTIONS', expectedCollections)
  assertCollectionList('cloudfunctions/beadProcessor/index.js', 'const collections', expectedCollections)

  section('JavaScript syntax')
  listFiles(root, (filePath) => filePath.endsWith('.js') && !isIgnoredPath(filePath))
    .forEach((filePath) => runNode(['--check', filePath]))

  section('Unit tests')
  runNode(['tests/localPatternGenerator.test.js'])

  console.log('\nPreflight check passed.')
}

function section(title) {
  console.log(`\n== ${title} ==`)
}

function assertFileExists(relativePath) {
  const filePath = path.join(root, relativePath)
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing required file: ${relativePath}`)
  }
  console.log(`ok ${relativePath}`)
}

function assertCollectionList(relativePath, marker, expected) {
  const filePath = path.join(root, relativePath)
  const content = fs.readFileSync(filePath, 'utf8')
  const actual = extractStringArray(content, marker)
  const missing = expected.filter((name) => !actual.includes(name))
  const extra = actual.filter((name) => !expected.includes(name))

  if (missing.length || extra.length) {
    throw new Error([
      `${relativePath} collection list mismatch.`,
      missing.length ? `Missing: ${missing.join(', ')}` : '',
      extra.length ? `Extra: ${extra.join(', ')}` : ''
    ].filter(Boolean).join(' '))
  }

  console.log(`ok ${relativePath}`)
}

function extractStringArray(content, marker) {
  const markerIndex = content.indexOf(marker)
  if (markerIndex < 0) throw new Error(`Cannot find marker: ${marker}`)

  const start = content.indexOf('[', markerIndex)
  if (start < 0) throw new Error(`Cannot find array start for marker: ${marker}`)

  let depth = 0
  let end = -1
  for (let index = start; index < content.length; index += 1) {
    const char = content[index]
    if (char === '[') depth += 1
    if (char === ']') depth -= 1
    if (depth === 0) {
      end = index
      break
    }
  }

  if (end < 0) throw new Error(`Cannot find array end for marker: ${marker}`)

  const arrayText = content.slice(start, end + 1)
  return Array.from(arrayText.matchAll(/['"]([^'"]+)['"]/g)).map((match) => match[1])
}

function listFiles(directory, predicate) {
  const result = []
  const entries = fs.readdirSync(directory, { withFileTypes: true })

  entries.forEach((entry) => {
    const filePath = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      if (!isIgnoredPath(filePath)) result.push(...listFiles(filePath, predicate))
      return
    }
    if (predicate(filePath)) result.push(path.relative(root, filePath))
  })

  return result.sort()
}

function isIgnoredPath(filePath) {
  const relativePath = path.relative(root, filePath).replace(/\\/g, '/')
  return relativePath === '.git' ||
    relativePath.startsWith('.git/') ||
    relativePath.includes('/node_modules/') ||
    relativePath.endsWith('/package-lock.json') ||
    relativePath.startsWith('UI设计方案/')
}

function runNode(args) {
  const command = process.execPath
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: 'inherit',
    shell: false
  })

  if (result.status !== 0) {
    throw new Error(`Command failed: node ${args.join(' ')}`)
  }
}

try {
  main()
} catch (error) {
  console.error(`\nPreflight check failed: ${error.message}`)
  process.exit(1)
}
