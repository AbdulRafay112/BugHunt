"""Build private Bug Hunt fixtures from the organizer's two source archives."""

import argparse
import json
import re
from pathlib import Path
from zipfile import ZipFile


def text(archive, path):
    return archive.read(path).decode('utf-8-sig').replace('\r\n', '\n')


def normalize_output(value):
    return '\n'.join(line.rstrip(' \t') for line in value.split('\n')).rstrip('\n')


def problem_details(value, question_id):
    parts = re.search(r'(?s)\n## Problem\n(.*?)\n## Sample tests\n', value)
    if not parts:
        raise ValueError(f'{question_id}: missing problem statement')
    statement = re.sub(r'^## (.+)$', r'\1', parts[1], flags=re.M)
    statement = re.sub(r'^```[^\n]*\n?', '', statement, flags=re.M).replace('`', '').strip()
    if question_id == 'R2-09':
        statement += '\nEvery vehicle ID used in an ADD command is unique within the input.'
    if question_id == 'R2-10':
        statement += ('\nEvery drone ID used in an ADD command is unique within the input.'
                      '\nEach test input contains at most 100 REPORT commands.')
    story = re.search(r'(?m)^\*([^*\n]+)\*$', value[:parts.start()])
    if not story:
        raise ValueError(f'{question_id}: missing story')
    return story[1], statement


def check_confirmed_rules(question_id, value):
    if question_id not in {'R2-09', 'R2-10'}:
        return
    count, *commands = value.splitlines()
    tokens = [command.split() for command in commands]
    ids = [command[2] for command in tokens if command[0] == 'ADD']
    if int(count) != len(tokens) or len(ids) != len(set(ids)):
        raise ValueError(f'{question_id}: invalid command count or duplicate ADD ID')
    if question_id == 'R2-10' and sum(command[0] == 'REPORT' for command in tokens) > 100:
        raise ValueError(f'{question_id}: input exceeds 100 REPORT commands')


def build(java, ports):
    java_root = 'BugHunt_Java_QuestionBank/'
    manifest = json.loads(text(java, java_root + 'manifest.json'))['questions']
    expected_ids = [f'R1-{level}{n:02}' for level, count in [('E', 10), ('M', 5), ('H', 5)]
                    for n in range(1, count + 1)] + [f'R2-{n:02}' for n in range(1, 11)]
    if [entry['id'] for entry in manifest] != expected_ids:
        raise ValueError('Unexpected question IDs or order in manifest')
    challenges, reference = [], []
    systems = ['Life Support', 'Navigation', 'Reactor Power']
    for index, entry in enumerate(manifest, 1):
        code = entry['id']
        root = java_root + entry['path'] + '/'
        story, statement = problem_details(text(java, root + 'problem.md'), code)
        starter = {'java': text(java, root + entry['buggy'])}
        fixed = {'java': text(java, root + entry['fixed'])}
        port_roots = {lang: f'BugHunt_Source_Files/{lang}/{code}/' for lang in ['cpp', 'python']}
        for lang, filename in [('cpp', 'main.cpp'), ('python', 'main.py')]:
            starter[lang] = text(ports, port_roots[lang] + filename)
            fixed[lang] = text(ports, port_roots[lang] + 'solution/' + filename)
        tests, expectations = [], []
        for visibility, case_count in [('public', 2), ('hidden', 3)]:
            cases = entry['tests'][visibility]
            if len(cases) != case_count:
                raise ValueError(f'{code}: wrong {visibility} test count')
            for number, case in enumerate(cases, 1):
                case_id = f'{visibility[0].upper()}{number}'
                test_input = text(java, root + case['in'])
                expected = normalize_output(text(java, root + case['out']))
                check_confirmed_rules(code, test_input)
                for port_root in port_roots.values():
                    stem = port_root + 'tests/' + case_id
                    port_input = text(ports, stem + '.in')
                    # The word-count problem explicitly treats trailing spaces as separators.
                    same_input = (port_input == test_input or (code == 'R1-E08' and
                                  normalize_output(port_input) == normalize_output(test_input)))
                    if (not same_input or
                            normalize_output(text(ports, stem + '.out')) != expected):
                        raise ValueError(f'{code} {case_id}: language test files disagree')
                tests.append({'input': test_input, 'expectedOutput': expected})
                expectations.append({'id': case_id, 'starterFails': case['exposes_bug']})
        second_round = entry['round'] == 2
        challenges.append(dict(id=index, roundNo=entry['round'], title=entry['title'],
                               room=systems[(index - 21) % len(systems)] if second_round else 'Signal Recovery',
                               points=entry['marks'], difficulty='hard' if second_round else entry['difficulty'].lower(),
                               story=story, statement=statement,
                               expectedBehavior='Match the stated output for every valid input.',
                               starter=starter, tests=tests, sampleCount=2))
        reference.append(dict(id=index, questionId=code, fixed=fixed, expectations=expectations))
    return challenges, reference


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ['java_archive', 'cpp_python_archive', 'roster', 'private_output']:
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    with ZipFile(args.java_archive) as java, ZipFile(args.cpp_python_archive) as ports:
        challenges, reference = build(java, ports)
    teams = json.loads(args.roster.read_text(encoding='utf-8-sig'))['teams']
    args.private_output.mkdir(parents=True, exist_ok=True)
    for name, value in [('contest.json', dict(ruleBook=True, teams=teams, challenges=challenges)),
                        ('reference.json', reference)]:
        (args.private_output / name).write_text(json.dumps(value, ensure_ascii=False), encoding='utf-8')
    print('Prepared 30 questions and 150 cases. Reference solutions are in a separate private file.')


if __name__ == '__main__':
    main()
